//! PandaMart by Leering (https://github.com/Leering/PandaMart, GPL-3.0),
//! downloaded on request from its GitHub releases and installed as a
//! native mod.
//!
//! Krypt does not ship PandaMart. When the player clicks Install or Update,
//! the launcher asks GitHub for the latest release, downloads its mods-folder
//! build (`phonemod.asi`, alone or inside a zip), checks the SHA-256 GitHub
//! publishes for the asset, and puts the file in the `mods` folder beside
//! krypt.exe, which the runtime loads at start (`apps/larp/src/mods.rs`).
//! The player's own `pandamart.ini` and `phonemod.ini` are never replaced;
//! the release's copies are only written when the player has none.
//!
//! Only the mod's own files are taken from a release: a full runtime build
//! that may sit in the same release (an exe, shaders) is never installed.

use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Component, Path, PathBuf},
    time::Duration,
};

use anyhow::{Context, Result, bail, ensure};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tempfile::NamedTempFile;
use zip::ZipArchive;

const LATEST: &str = "https://api.github.com/repos/Leering/PandaMart/releases/latest";
/// The mod's DLL, as PandaMart's own installer names it (`phonemod-setup`).
pub const DLL: &str = "phonemod.asi";
/// Settings the player edits: kept as they are on every update.
const KEEP: &[&str] = &["pandamart.ini", "phonemod.ini"];
/// The shop's pictures, beside the DLL (`LARP_SHOP_PICTURES`).
const CATALOG: &str = "catalog";
/// What Krypt installed, beside the DLL.
const RECORD: &str = "pandamart.krypt.json";
const MAX_DOWNLOAD: u64 = 512 * 1024 * 1024;
const MAX_MEMBER: u64 = 256 * 1024 * 1024;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub version: String,
    pub asset: String,
    pub sha256: String,
    /// Files Krypt wrote, relative to the mods folder.
    pub files: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub mods_dir: String,
    pub installed: bool,
    pub record: Option<Record>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Release {
    pub version: String,
    pub asset: String,
    pub size: u64,
    pub url: String,
    pub page: String,
    /// SHA-256 GitHub publishes for the asset, when it does.
    pub sha256: Option<String>,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    size: u64,
    browser_download_url: String,
    #[serde(default)]
    digest: Option<String>,
}

pub fn mods_dir(root: &Path) -> PathBuf {
    root.join("mods")
}

fn read_record(dir: &Path) -> Option<Record> {
    fs::read(dir.join(RECORD))
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
}

pub fn status(root: &Path) -> Status {
    let dir = mods_dir(root);
    Status {
        mods_dir: dir.to_string_lossy().into_owned(),
        installed: dir.join(DLL).is_file(),
        record: read_record(&dir),
    }
}

fn client(timeout: u64) -> Result<Client> {
    Ok(Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(timeout))
        .user_agent("Krypt-Launcher")
        .build()?)
}

/// Which asset of a release holds the mods-folder build: the DLL itself,
/// else a zip whose name says it is the mod (not the full runtime build).
fn pick_asset(assets: &[GhAsset]) -> Option<&GhAsset> {
    let name = |a: &GhAsset| a.name.to_ascii_lowercase();
    assets
        .iter()
        .find(|a| name(a) == DLL)
        .or_else(|| assets.iter().find(|a| name(a).ends_with(".asi")))
        .or_else(|| {
            let zips: Vec<_> = assets.iter().filter(|a| name(a).ends_with(".zip")).collect();
            zips.iter()
                .find(|a| {
                    let n = name(a);
                    n.contains("phonemod") || (n.contains("mod") && !n.contains("win64"))
                })
                .or_else(|| zips.iter().find(|a| name(a).contains("pandamart")))
                .or_else(|| zips.first())
                .copied()
        })
}

pub fn latest() -> Result<Release> {
    let release: GhRelease = client(20)?
        .get(LATEST)
        .header("Accept", "application/vnd.github+json")
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|e| anyhow::anyhow!("Could not reach GitHub. {}", crate::runtimes::transfer_problem(&e)))?
        .bytes()
        .map_err(|e| anyhow::anyhow!("Could not reach GitHub. {}", crate::runtimes::transfer_problem(&e)))
        .and_then(|body| serde_json::from_slice(&body).context("GitHub sent an answer Krypt cannot read"))?;
    let asset = pick_asset(&release.assets)
        .with_context(|| format!("PandaMart {} has no mods-folder file to install", release.tag_name))?;
    Ok(Release {
        version: release.tag_name.trim_start_matches('v').to_owned(),
        asset: asset.name.clone(),
        size: asset.size,
        url: asset.browser_download_url.clone(),
        page: release.html_url,
        sha256: asset
            .digest
            .as_deref()
            .and_then(|d| d.strip_prefix("sha256:"))
            .map(str::to_ascii_lowercase),
    })
}

fn sha256(mut source: impl Read) -> Result<String> {
    let mut hash = Sha256::new();
    std::io::copy(&mut source, &mut hash)?;
    Ok(format!("{:x}", hash.finalize()))
}

fn download(release: &Release, dir: &Path) -> Result<NamedTempFile> {
    ensure!(
        release.url.starts_with("https://github.com/") || release.url.starts_with("https://objects.githubusercontent.com/"),
        "The PandaMart download does not come from GitHub"
    );
    ensure!(release.size <= MAX_DOWNLOAD, "The PandaMart download is too large");
    let mut response = client(900)?
        .get(&release.url)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|e| anyhow::anyhow!("Could not download PandaMart. {}", crate::runtimes::transfer_problem(&e)))?;
    let mut file = NamedTempFile::new_in(dir)?;
    let bytes = std::io::copy(&mut (&mut response).take(MAX_DOWNLOAD + 1), &mut file)?;
    ensure!(bytes <= MAX_DOWNLOAD, "The PandaMart download is too large");
    file.seek(SeekFrom::Start(0))?;
    Ok(file)
}

/// A safe relative path below the mods folder, or None.
fn inside(name: &str) -> Option<PathBuf> {
    let path = Path::new(name);
    path.components()
        .all(|c| matches!(c, Component::Normal(_)))
        .then(|| path.to_path_buf())
}

/// The files to write, relative to the mods folder, with their bytes.
fn files_from(release: &Release, mut source: NamedTempFile) -> Result<Vec<(PathBuf, Vec<u8>)>> {
    if release.asset.to_ascii_lowercase().ends_with(".asi") {
        let mut bytes = Vec::new();
        source.read_to_end(&mut bytes)?;
        return Ok(vec![(PathBuf::from(DLL), bytes)]);
    }
    let mut archive = ZipArchive::new(source).context("Opening the PandaMart archive")?;
    // Files sit beside the DLL in the archive: find it, then take its folder.
    let dll_entry = (0..archive.len())
        .filter_map(|i| archive.by_index(i).ok().map(|e| e.name().replace('\\', "/")))
        .find(|n| n.rsplit('/').next().is_some_and(|f| f.eq_ignore_ascii_case(DLL)))
        .with_context(|| format!("{} has no {DLL}", release.asset))?;
    let base = dll_entry.rsplit_once('/').map(|(b, _)| format!("{b}/")).unwrap_or_default();
    let mut out = Vec::new();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().replace('\\', "/");
        let Some(rel) = name.strip_prefix(&base) else { continue };
        let lower = rel.to_ascii_lowercase();
        let wanted = lower == DLL
            || KEEP.contains(&lower.as_str())
            || lower.starts_with(&format!("{CATALOG}/"));
        if !wanted {
            continue;
        }
        let Some(path) = inside(rel) else { continue };
        ensure!(entry.size() <= MAX_MEMBER, "{rel} is too large");
        let mut bytes = Vec::new();
        entry.by_ref().take(MAX_MEMBER + 1).read_to_end(&mut bytes)?;
        out.push((path, bytes));
    }
    Ok(out)
}

fn write_atomic(target: &Path, bytes: &[u8]) -> Result<()> {
    let parent = target.parent().context("No folder for the file")?;
    fs::create_dir_all(parent)?;
    let mut temp = NamedTempFile::new_in(parent)?;
    temp.write_all(bytes)?;
    temp.as_file().sync_all()?;
    temp.persist(target)
        .with_context(|| format!("Writing {}", target.display()))?;
    Ok(())
}

/// Installs or updates PandaMart in `root\mods`. The previous DLL is kept
/// as `phonemod.asi.bak`.
pub fn install(root: &Path) -> Result<Record> {
    let release = latest()?;
    let dir = mods_dir(root);
    fs::create_dir_all(&dir)?;
    let file = download(&release, &dir)?;
    let actual = sha256(file.reopen()?)?;
    match &release.sha256 {
        Some(expected) => ensure!(
            &actual == expected,
            "SHA-256 mismatch for {}: the download is not the file GitHub lists. Nothing was changed.",
            release.asset
        ),
        None => bail!(
            "GitHub gives no SHA-256 for {}, so Krypt cannot check it. Nothing was changed.",
            release.asset
        ),
    }
    let files = files_from(&release, file)?;
    ensure!(
        files.iter().any(|(p, _)| p.as_os_str().eq_ignore_ascii_case(DLL)),
        "{} has no {DLL}",
        release.asset
    );
    let dll = dir.join(DLL);
    if dll.is_file() {
        fs::copy(&dll, dir.join(format!("{DLL}.bak"))).context("Keeping a copy of the current PandaMart")?;
    }
    let mut written = Vec::new();
    for (rel, bytes) in files {
        let target = dir.join(&rel);
        let keep = KEEP.iter().any(|k| rel.as_os_str().eq_ignore_ascii_case(k));
        if keep && target.exists() {
            continue;
        }
        write_atomic(&target, &bytes)?;
        written.push(rel.to_string_lossy().replace('\\', "/"));
    }
    let record = Record {
        version: release.version,
        asset: release.asset,
        sha256: actual,
        files: written,
    };
    write_atomic(&dir.join(RECORD), &serde_json::to_vec_pretty(&record)?)?;
    Ok(record)
}

/// Removes the DLL Krypt installed. The player's settings stay.
pub fn remove(root: &Path) -> Result<()> {
    let dir = mods_dir(root);
    for name in [DLL.to_owned(), format!("{DLL}.bak"), RECORD.to_owned()] {
        let path = dir.join(name);
        if path.is_file() {
            fs::remove_file(&path).with_context(|| format!("Removing {}", path.display()))?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asset(name: &str) -> GhAsset {
        GhAsset { name: name.into(), size: 1, browser_download_url: String::new(), digest: None }
    }

    #[test]
    fn picks_the_mod_build_never_the_runtime() {
        let a = [asset("vodka-win64.zip"), asset("SHA256SUMS.txt"), asset("phonemod.asi")];
        assert_eq!(pick_asset(&a).unwrap().name, "phonemod.asi");
        let b = [asset("vodka-win64.zip"), asset("PandaMart-phonemod-5.2.1.zip")];
        assert_eq!(pick_asset(&b).unwrap().name, "PandaMart-phonemod-5.2.1.zip");
        assert!(pick_asset(&[asset("notes.txt")]).is_none());
    }

    #[test]
    fn takes_only_the_mod_files_beside_the_dll() {
        let dir = tempfile::tempdir().unwrap();
        let mut zip = zip::ZipWriter::new(NamedTempFile::new_in(dir.path()).unwrap());
        let opts = zip::write::SimpleFileOptions::default();
        for (name, body) in [
            ("PandaMart/phonemod.asi", "dll"),
            ("PandaMart/pandamart.ini", "ini"),
            ("PandaMart/catalog/a.png", "png"),
            ("PandaMart/vodka.exe", "exe"),
            ("PandaMart/../evil.dll", "x"),
        ] {
            zip.start_file(name, opts).unwrap();
            zip.write_all(body.as_bytes()).unwrap();
        }
        let mut file = zip.finish().unwrap();
        file.seek(SeekFrom::Start(0)).unwrap();
        let release = Release {
            version: "5.2.1".into(),
            asset: "PandaMart.zip".into(),
            size: 1,
            url: String::new(),
            page: String::new(),
            sha256: None,
        };
        let mut names: Vec<_> = files_from(&release, file)
            .unwrap()
            .into_iter()
            .map(|(p, _)| p.to_string_lossy().replace('\\', "/"))
            .collect();
        names.sort();
        assert_eq!(names, ["catalog/a.png", "pandamart.ini", "phonemod.asi"]);
    }

    #[test]
    fn remove_keeps_the_players_settings() {
        let root = tempfile::tempdir().unwrap();
        let dir = mods_dir(root.path());
        fs::create_dir_all(&dir).unwrap();
        for name in [DLL, "pandamart.ini", RECORD] {
            fs::write(dir.join(name), b"x").unwrap();
        }
        remove(root.path()).unwrap();
        assert!(!dir.join(DLL).exists());
        assert!(dir.join("pandamart.ini").exists());
    }
}
