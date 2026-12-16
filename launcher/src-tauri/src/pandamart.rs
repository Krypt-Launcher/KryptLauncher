//! PandaMart by Leering (https://github.com/Leering/PandaMart, GPL-3.0),
//! downloaded on request from its GitHub releases and installed as a
//! native mod.
//!
//! Krypt does not ship PandaMart. When the player clicks Install or Update,
//! the launcher asks GitHub for the latest release, downloads its zip, checks
//! the SHA-256 GitHub publishes for it, and copies the zip's `mods` folder
//! (the plugin, named per version like `phonemod-v5.2.1.dll`, its `catalog`
//! pictures and `pandamart.ini`) into the `mods` folder beside krypt.exe,
//! which the runtime loads at start (`apps/larp/src/mods.rs`). This is what
//! PandaMart's README asks for. Only one PandaMart plugin may be enabled, so
//! older ones (`phonemod*.dll`, `phonemod*.asi`) move to `mods/pandamart-old`,
//! which the runtime does not read. The player's own `pandamart.ini` and
//! `phonemod.ini` are never replaced; the release's copies are only written
//! when the player has none.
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
/// PandaMart's plugin: `phonemod-v5.2.1.dll` in v5.2.1, `phonemod.asi` in
/// some older builds.
const PLUGIN_PREFIX: &str = "phonemod";
/// Where older PandaMart plugins go: the runtime only loads the files at the
/// top of the mods folder.
const OLD: &str = "pandamart-old";
/// Settings the player edits: kept as they are on every update.
const KEEP: &[&str] = &["pandamart.ini", "phonemod.ini"];
/// The shop's pictures, beside the DLL (`LARP_SHOP_PICTURES`).
const CATALOG: &str = "catalog";
/// What Krypt installed, beside the DLL.
const RECORD: &str = "pandamart.krypt.json";
const MAX_DOWNLOAD: u64 = 512 * 1024 * 1024;
const MAX_MEMBER: u64 = 256 * 1024 * 1024;

/// Is this file name a PandaMart plugin (`phonemod*.dll` or `phonemod*.asi`)?
pub fn is_plugin(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with(PLUGIN_PREFIX) && (lower.ends_with(".dll") || lower.ends_with(".asi"))
}

/// The PandaMart plugins at the top of the mods folder.
fn plugins_in(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.path().is_file())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| is_plugin(n))
        .collect();
    names.sort();
    names
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub version: String,
    pub asset: String,
    pub sha256: String,
    /// Files Krypt wrote, relative to the mods folder.
    pub files: Vec<String>,
    /// Pictures in `mods/catalog` after the install.
    #[serde(default)]
    pub catalog_files: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub mods_dir: String,
    pub installed: bool,
    pub record: Option<Record>,
    /// Files in `mods/catalog`: PandaMart's property and vehicle pictures.
    pub catalog_files: usize,
}

/// Files below `dir`, at any depth.
fn count_files(dir: &Path) -> usize {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| {
            let path = e.path();
            if path.is_dir() { count_files(&path) } else { usize::from(path.is_file()) }
        })
        .sum()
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
        installed: !plugins_in(&dir).is_empty(),
        record: read_record(&dir),
        catalog_files: count_files(&dir.join(CATALOG)),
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

/// Which asset of a release holds the mods-folder build: the plugin itself,
/// else a zip whose name says it is the mod (not the full runtime build).
fn pick_asset(assets: &[GhAsset]) -> Option<&GhAsset> {
    let name = |a: &GhAsset| a.name.to_ascii_lowercase();
    assets
        .iter()
        .find(|a| is_plugin(&a.name))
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
        .map_err(|e| {
            anyhow::anyhow!(
                "Could not download PandaMart ({}). {}",
                release.url,
                crate::runtimes::transfer_problem(&e)
            )
        })?;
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
    if is_plugin(&release.asset) {
        let mut bytes = Vec::new();
        source.read_to_end(&mut bytes)?;
        return Ok(vec![(PathBuf::from(&release.asset), bytes)]);
    }
    let mut archive = ZipArchive::new(source)
        .with_context(|| format!("{} is not a zip Krypt can open", release.asset))?;
    let names: Vec<String> = (0..archive.len())
        .filter_map(|i| archive.by_index(i).ok().map(|e| e.name().replace('\\', "/")))
        .collect();
    // The files sit beside the plugin (`mods/` in the release zip): find the
    // plugin, the one closest to the top, then take its folder.
    let plugin_entry = names
        .iter()
        .filter(|n| n.rsplit('/').next().is_some_and(is_plugin))
        .min_by_key(|n| n.matches('/').count())
        .cloned()
        .with_context(|| {
            format!(
                "{} has no PandaMart plugin (phonemod*.dll or phonemod*.asi). It holds: {}",
                release.asset,
                summary(&names)
            )
        })?;
    let base = plugin_entry.rsplit_once('/').map(|(b, _)| format!("{b}/")).unwrap_or_default();
    let mut out = Vec::new();
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let name = entry.name().replace('\\', "/");
        let Some(rel) = name.strip_prefix(&base) else { continue };
        let lower = rel.to_ascii_lowercase();
        let wanted = (!rel.contains('/') && is_plugin(rel))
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

/// Is this path, relative to the mods folder, one of the catalog pictures?
fn is_catalog(rel: &Path) -> bool {
    rel.components()
        .next()
        .is_some_and(|c| c.as_os_str().eq_ignore_ascii_case(CATALOG))
}

/// The first entries of an archive, for an error message.
fn summary(names: &[String]) -> String {
    let mut shown: Vec<&str> = names.iter().take(8).map(String::as_str).collect();
    if names.len() > shown.len() {
        shown.push("…");
    }
    shown.join(", ")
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

/// Installs or updates PandaMart in `root\mods`. Older PandaMart plugins
/// move to `mods\pandamart-old`, so only the new one loads.
pub fn install(root: &Path) -> Result<Record> {
    let release = latest()?;
    let dir = mods_dir(root);
    fs::create_dir_all(&dir).with_context(|| format!("Creating {}", dir.display()))?;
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
    let record = install_files(&dir, &release, files_from(&release, file)?)?;
    Ok(Record { sha256: actual, ..record })
}

/// Writes the files of a release into the mods folder `dir`.
fn install_files(dir: &Path, release: &Release, files: Vec<(PathBuf, Vec<u8>)>) -> Result<Record> {
    let plugin = files
        .iter()
        .map(|(p, _)| p.to_string_lossy().into_owned())
        .find(|p| !p.contains(['/', '\\']) && is_plugin(p))
        .with_context(|| format!("{} has no PandaMart plugin (phonemod*.dll or phonemod*.asi)", release.asset))?;
    for old in plugins_in(dir) {
        if old.eq_ignore_ascii_case(&plugin) {
            continue;
        }
        let target = dir.join(OLD).join(&old);
        fs::create_dir_all(dir.join(OLD))?;
        if target.exists() {
            fs::remove_file(&target).with_context(|| format!("Replacing {}", target.display()))?;
        }
        fs::rename(dir.join(&old), &target)
            .with_context(|| format!("Moving the old PandaMart {old} out of the mods folder (is the game running?)"))?;
    }
    let in_archive = files.iter().filter(|(p, _)| is_catalog(p)).count();
    let mut written = Vec::new();
    for (rel, bytes) in files {
        let target = dir.join(&rel);
        let keep = KEEP.iter().any(|k| rel.as_os_str().eq_ignore_ascii_case(k));
        if keep && target.exists() {
            continue;
        }
        if is_catalog(&rel) {
            // Pictures are plain new files: written directly, then checked.
            let parent = target.parent().context("No folder for the picture")?;
            fs::create_dir_all(parent).with_context(|| format!("Creating {}", parent.display()))?;
            fs::write(&target, &bytes).with_context(|| format!("Writing {}", target.display()))?;
        } else {
            write_atomic(&target, &bytes)
                .with_context(|| format!("Writing {} (is the game running?)", target.display()))?;
        }
        let size = fs::metadata(&target).map(|m| m.len()).unwrap_or(0);
        ensure!(
            size == bytes.len() as u64,
            "{} was not written completely ({size} of {} bytes)",
            target.display(),
            bytes.len()
        );
        written.push(rel.to_string_lossy().replace('\\', "/"));
    }
    let catalog_files = count_files(&dir.join(CATALOG));
    ensure!(
        catalog_files >= in_archive,
        "Only {catalog_files} of the {in_archive} catalog pictures are in {}",
        dir.join(CATALOG).display()
    );
    let record = Record {
        version: release.version.clone(),
        asset: release.asset.clone(),
        sha256: String::new(),
        files: written,
        catalog_files,
    };
    write_atomic(&dir.join(RECORD), &serde_json::to_vec_pretty(&record)?)?;
    Ok(record)
}

/// Removes the PandaMart plugins and what Krypt kept of older ones. The
/// player's settings and the pictures stay.
pub fn remove(root: &Path) -> Result<()> {
    let dir = mods_dir(root);
    let mut names = plugins_in(&dir);
    names.push(RECORD.to_owned());
    names.push("phonemod.asi.bak".to_owned());
    for name in names {
        let path = dir.join(name);
        if path.is_file() {
            fs::remove_file(&path).with_context(|| format!("Removing {} (is the game running?)", path.display()))?;
        }
    }
    let old = dir.join(OLD);
    if old.is_dir() {
        fs::remove_dir_all(&old).with_context(|| format!("Removing {}", old.display()))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn asset(name: &str) -> GhAsset {
        GhAsset { name: name.into(), size: 1, browser_download_url: String::new(), digest: None }
    }

    fn release(asset: &str) -> Release {
        Release {
            version: "5.2.1".into(),
            asset: asset.into(),
            size: 1,
            url: String::new(),
            page: String::new(),
            sha256: None,
        }
    }

    fn zip_of(dir: &Path, entries: &[(&str, &str)]) -> NamedTempFile {
        let mut zip = zip::ZipWriter::new(NamedTempFile::new_in(dir).unwrap());
        let opts = zip::write::SimpleFileOptions::default();
        for (name, body) in entries {
            zip.start_file(*name, opts).unwrap();
            zip.write_all(body.as_bytes()).unwrap();
        }
        let mut file = zip.finish().unwrap();
        file.seek(SeekFrom::Start(0)).unwrap();
        file
    }

    fn names(files: &[(PathBuf, Vec<u8>)]) -> Vec<String> {
        let mut names: Vec<_> = files.iter().map(|(p, _)| p.to_string_lossy().replace('\\', "/")).collect();
        names.sort();
        names
    }

    #[test]
    fn recognises_every_plugin_name() {
        assert!(is_plugin("phonemod-v5.2.1.dll"));
        assert!(is_plugin("PhoneMod.asi"));
        assert!(!is_plugin("phonemod.ini"));
        assert!(!is_plugin("vicehook.dll"));
    }

    #[test]
    fn picks_the_mod_build_never_the_runtime() {
        let a = [asset("vodka-win64.zip"), asset("SHA256SUMS.txt"), asset("phonemod.asi")];
        assert_eq!(pick_asset(&a).unwrap().name, "phonemod.asi");
        let b = [asset("vodka-win64.zip"), asset("PandaMart-phonemod-5.2.1.zip")];
        assert_eq!(pick_asset(&b).unwrap().name, "PandaMart-phonemod-5.2.1.zip");
        let c = [asset("PandaMart-v5.2.1.zip")];
        assert_eq!(pick_asset(&c).unwrap().name, "PandaMart-v5.2.1.zip");
        assert!(pick_asset(&[asset("notes.txt")]).is_none());
    }

    /// The layout of the real v5.2.1 release zip: `mods/` holds the plugin,
    /// its settings and pictures; the rest is documentation and sources.
    #[test]
    fn takes_the_mods_folder_of_the_release_zip() {
        let dir = tempfile::tempdir().unwrap();
        let file = zip_of(dir.path(), &[
            ("README.txt", "readme"),
            ("source.zip", "src"),
            ("mods/phonemod-v5.2.1.dll", "dll"),
            ("mods/pandamart.ini", "ini"),
            ("mods/catalog/vehicles/a.jpg", "jpg"),
            ("mods/../evil.dll", "x"),
            ("mods/sub/phonemod-other.dll", "x"),
        ]);
        let files = files_from(&release("PandaMart-v5.2.1.zip"), file).unwrap();
        assert_eq!(names(&files), ["catalog/vehicles/a.jpg", "pandamart.ini", "phonemod-v5.2.1.dll"]);
    }

    #[test]
    fn a_zip_without_plugin_says_what_it_holds() {
        let dir = tempfile::tempdir().unwrap();
        let file = zip_of(dir.path(), &[("README.txt", "r"), ("source.zip", "s")]);
        let error = files_from(&release("PandaMart.zip"), file).unwrap_err().to_string();
        assert!(error.contains("README.txt") && error.contains("phonemod"), "{error}");
    }

    #[test]
    fn update_moves_old_plugins_and_keeps_settings() {
        let root = tempfile::tempdir().unwrap();
        let dir = mods_dir(root.path());
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("phonemod.asi"), b"old").unwrap();
        fs::write(dir.join("phonemod-v5.2.dll"), b"old").unwrap();
        fs::write(dir.join("pandamart.ini"), b"mine").unwrap();
        fs::write(dir.join("other.dll"), b"other").unwrap();
        let files = vec![
            (PathBuf::from("phonemod-v5.2.1.dll"), b"new".to_vec()),
            (PathBuf::from("pandamart.ini"), b"theirs".to_vec()),
            (PathBuf::from("catalog/a.jpg"), b"jpg".to_vec()),
        ];
        let record = install_files(&dir, &release("PandaMart-v5.2.1.zip"), files).unwrap();
        assert_eq!(plugins_in(&dir), ["phonemod-v5.2.1.dll"]);
        assert!(dir.join(OLD).join("phonemod.asi").is_file());
        assert!(dir.join(OLD).join("phonemod-v5.2.dll").is_file());
        assert_eq!(fs::read(dir.join("pandamart.ini")).unwrap(), b"mine");
        assert!(dir.join("other.dll").is_file());
        assert!(dir.join("catalog/a.jpg").is_file());
        assert_eq!(record.files, ["phonemod-v5.2.1.dll", "catalog/a.jpg"]);
        assert!(status(root.path()).installed);

        remove(root.path()).unwrap();
        assert!(plugins_in(&dir).is_empty());
        assert!(!dir.join(OLD).exists());
        assert!(dir.join("pandamart.ini").exists());
        assert!(dir.join("other.dll").exists());
        assert!(!status(root.path()).installed);
    }

    /// Installs from a real release zip: `PANDAMART_ZIP=path cargo test -- --ignored`.
    #[test]
    #[ignore]
    fn installs_from_the_real_release_zip() {
        let path = std::env::var("PANDAMART_ZIP").expect("PANDAMART_ZIP");
        let root = tempfile::tempdir().unwrap();
        let dir = mods_dir(root.path());
        fs::create_dir_all(&dir).unwrap();
        let mut temp = NamedTempFile::new_in(root.path()).unwrap();
        std::io::copy(&mut fs::File::open(path).unwrap(), &mut temp).unwrap();
        temp.seek(SeekFrom::Start(0)).unwrap();
        let rel = release("PandaMart-v5.2.1.zip");
        let files = files_from(&rel, temp).unwrap();
        let record = install_files(&dir, &rel, files).unwrap();
        println!("installed {} files, {} pictures: {:?}", record.files.len(), record.catalog_files, &record.files[..3]);
        assert_eq!(record.catalog_files, 231);
        assert_eq!(status(root.path()).catalog_files, 231);
        // An update over a full mods folder keeps the settings and the pictures.
        fs::write(dir.join("pandamart.ini"), b"mine").unwrap();
        let mut again = NamedTempFile::new_in(root.path()).unwrap();
        std::io::copy(&mut fs::File::open(std::env::var("PANDAMART_ZIP").unwrap()).unwrap(), &mut again).unwrap();
        again.seek(SeekFrom::Start(0)).unwrap();
        let record = install_files(&dir, &rel, files_from(&rel, again).unwrap()).unwrap();
        assert_eq!(record.catalog_files, 231);
        assert_eq!(fs::read(dir.join("pandamart.ini")).unwrap(), b"mine");
        assert_eq!(plugins_in(&dir), ["phonemod-v5.2.1.dll"]);
        assert!(dir.join("pandamart.ini").is_file());
        assert!(dir.join("catalog").is_dir());
    }
}
