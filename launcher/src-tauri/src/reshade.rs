//! ReShade for Krypt: download, install, presets, uninstall and backups.
//!
//! ReShade's licence does not allow sharing its binaries, so Krypt never ships
//! them: the player's own PC downloads the official setup from reshade.me over
//! HTTPS, and Krypt takes `ReShade64.dll` out of it. The DLL must be a 64-bit
//! Windows DLL whose file version is the one Krypt expects. Shaders come from
//! the official shader repositories on GitHub, pinned by commit and SHA-256.
//!
//! krypt.exe renders with Direct3D 12 through DXGI, so ReShade is installed as
//! `dxgi.dll` beside it, with `ReShade.ini`, `reshade-shaders/` and
//! `reshade-presets/`. `reshade-krypt.json` lists every file Krypt wrote, so
//! uninstalling removes exactly those and an unknown `dxgi.dll` is never
//! overwritten without the player's say-so.

use std::{
    fs,
    io::{Cursor, Read},
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use anyhow::{Context, Result, bail, ensure};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zip::ZipArchive;

use crate::dlss::{file_version, log};

pub const VERSION: &str = "6.8.0";
const SETUP_URL: &str = "https://reshade.me/downloads/ReShade_Setup_6.8.0.exe";
/// SHA-256 of the official setup, once confirmed against reshade.me. Until
/// then the DLL inside is checked for its architecture and version instead.
const SETUP_SHA256: Option<&str> = None;
const MAX_SETUP: u64 = 96 * 1024 * 1024;
const MANIFEST: &str = "reshade-krypt.json";
const DLL: &str = "dxgi.dll";
const INI: &str = "ReShade.ini";
const PRESET_DIR: &str = "reshade-presets";

/// Error text the UI recognises to ask before replacing someone else's dxgi.dll.
pub const FOREIGN_DLL: &str = "Another dxgi.dll is already next to krypt.exe.";

struct ShaderFile {
    url: &'static str,
    target: &'static str,
    sha256: &'static str,
}

// Shader sources, pinned by commit: crosire/reshade-shaders@fd00221 (slim)
// and CeeJayDK/SweetFX@93ddf39 (MIT licence, copied beside the shaders).
macro_rules! shader {
    ($base:expr, $path:literal, $target:literal, $sha:literal) => {
        ShaderFile {
            url: concat!($base, "/", $path),
            target: $target,
            sha256: $sha,
        }
    };
}

const SHADERS: &[ShaderFile] = &[
    shader!(
        "https://raw.githubusercontent.com/crosire/reshade-shaders/fd0022170615ce0d8162d219bff07232fa6dd84f",
        "Shaders/ReShade.fxh",
        "reshade-shaders/Shaders/ReShade.fxh",
        "6dabfbbaf968c3871905d2ea17f96572ff7b1cec01310b5d0e5252b66b30174f"
    ),
    shader!(
        "https://raw.githubusercontent.com/crosire/reshade-shaders/fd0022170615ce0d8162d219bff07232fa6dd84f",
        "Shaders/ReShadeUI.fxh",
        "reshade-shaders/Shaders/ReShadeUI.fxh",
        "78adf672df47460297eb9fe6dd238d2aafa24510b52b84feb1a745dff70eb901"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/Vibrance.fx",
        "reshade-shaders/Shaders/SweetFX/Vibrance.fx",
        "b9189a28ca4a645a0e188f8396c81889d217e3c706e8900dfe6594d43e7c33eb"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/Curves.fx",
        "reshade-shaders/Shaders/SweetFX/Curves.fx",
        "8368029d2254856505abf7dd789342024465403da49434dd776c6d1af4079a98"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/LumaSharpen.fx",
        "reshade-shaders/Shaders/SweetFX/LumaSharpen.fx",
        "7b358ebbdaa7bc4c44ebf6e9d41afcb3f21ee3dde5c5f85bf40201d5c6044680"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/Tonemap.fx",
        "reshade-shaders/Shaders/SweetFX/Tonemap.fx",
        "bbe2e7eb8d6f9fb4316bad8c85b5bfd1d98f0903d2cd962fd5d4c0ebbde3c5f3"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/Vignette.fx",
        "reshade-shaders/Shaders/SweetFX/Vignette.fx",
        "a7358b592830fa74a0a50a842682c99db751e35666e49c229567daf9ea59afa2"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/CAS.fx",
        "reshade-shaders/Shaders/SweetFX/CAS.fx",
        "5cbf1468b75d0d221067bdc7bca658f531816c3b24e0eef8654d9d2a7d1a1c46"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "Shaders/SweetFX/LiftGammaGain.fx",
        "reshade-shaders/Shaders/SweetFX/LiftGammaGain.fx",
        "5a6b6c85d0e09ed4c507f3b5f1b3b2f4f0f1268e24bb0ec81edbd431e28566df"
    ),
    shader!(
        "https://raw.githubusercontent.com/CeeJayDK/SweetFX/93ddf39b357f5da534ed6d34ba4ec8cc7dcfa361",
        "LICENSE",
        "reshade-shaders/SweetFX-LICENSE.txt",
        "9b2e0b3ff53493f211e39390947716cd16ee559303dac0713ad4b12228dbce51"
    ),
];

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Preset {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub version: &'static str,
    #[serde(skip)]
    body: &'static str,
}

pub const PRESETS: &[Preset] = &[
    Preset {
        id: "krypt-neon",
        name: "Krypt Neon",
        description: "Punchier colours and a light sharpen for neon nights.",
        version: "1.0",
        body: "Techniques=Vibrance@Vibrance.fx,Curves@Curves.fx,LiftGammaGain@LiftGammaGain.fx,LumaSharpen@LumaSharpen.fx\n\n\
[Vibrance.fx]\nVibrance=0.300000\nVibranceRGBBalance=1.000000,1.000000,1.000000\nVibrance_Luma=0\n\n\
[Curves.fx]\nMode=0\nFormula=4\nContrast=0.120000\n\n\
[LiftGammaGain.fx]\nRGB_Lift=1.000000,1.000000,1.000000\nRGB_Gamma=1.000000,1.000000,1.000000\nRGB_Gain=1.020000,0.990000,1.030000\n\n\
[LumaSharpen.fx]\nsharp_strength=0.450000\nsharp_clamp=0.035000\npattern=1\noffset_bias=1.000000\nshow_sharpen=0\n",
    },
    Preset {
        id: "sunset",
        name: "Sunset",
        description: "Warm golden-hour tones with a soft vignette.",
        version: "1.0",
        body: "Techniques=LiftGammaGain@LiftGammaGain.fx,Tonemap@Tonemap.fx,Vignette@Vignette.fx\n\n\
[LiftGammaGain.fx]\nRGB_Lift=1.000000,0.985000,0.970000\nRGB_Gamma=1.000000,1.000000,1.000000\nRGB_Gain=1.050000,1.000000,0.940000\n\n\
[Tonemap.fx]\nGamma=1.000000\nExposure=0.000000\nSaturation=0.120000\nBleach=0.000000\nDefog=0.000000\nFogColor=0.000000,0.000000,1.000000\n\n\
[Vignette.fx]\nType=0\nRatio=1.000000\nRadius=2.000000\nAmount=-0.250000\nSlope=2\nCenter=0.500000,0.500000\n",
    },
    Preset {
        id: "clear",
        name: "Clear and natural",
        description: "Only sharpening and a hint of colour. Closest to the original look.",
        version: "1.0",
        body: "Techniques=ContrastAdaptiveSharpen@CAS.fx,Vibrance@Vibrance.fx\n\n\
[CAS.fx]\nContrast=0.000000\nSharpening=0.600000\n\n\
[Vibrance.fx]\nVibrance=0.100000\nVibranceRGBBalance=1.000000,1.000000,1.000000\nVibrance_Luma=0\n",
    },
    Preset {
        id: "cinema-night",
        name: "Cinema night",
        description: "Deeper contrast, slightly muted colours and a darker frame.",
        version: "1.0",
        body: "Techniques=Tonemap@Tonemap.fx,Curves@Curves.fx,Vignette@Vignette.fx\n\n\
[Tonemap.fx]\nGamma=1.050000\nExposure=-0.050000\nSaturation=-0.050000\nBleach=0.000000\nDefog=0.000000\nFogColor=0.000000,0.000000,1.000000\n\n\
[Curves.fx]\nMode=0\nFormula=4\nContrast=0.180000\n\n\
[Vignette.fx]\nType=0\nRatio=1.000000\nRadius=1.800000\nAmount=-0.350000\nSlope=2\nCenter=0.500000,0.500000\n",
    },
];

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct ManifestFile {
    path: String,
    sha256: String,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    version: String,
    installed: u64,
    files: Vec<ManifestFile>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub game_found: bool,
    pub api: Option<&'static str>,
    pub installed: bool,
    pub installed_version: Option<String>,
    pub latest_version: &'static str,
    pub managed: bool,
    pub foreign_dll: bool,
    pub damaged: Vec<String>,
    pub active_preset: Option<String>,
    pub presets: &'static [Preset],
    pub backups: Vec<String>,
}

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn read_manifest(root: &Path) -> Option<Manifest> {
    serde_json::from_str(&fs::read_to_string(root.join(MANIFEST)).ok()?).ok()
}

/// Which graphics API krypt.exe imports, read from its import names.
fn detect_api(exe: &[u8]) -> Option<&'static str> {
    let lower = |needle: &[u8]| {
        exe.windows(needle.len())
            .any(|w| w.eq_ignore_ascii_case(needle))
    };
    if lower(b"d3d12.dll") {
        Some("Direct3D 12")
    } else if lower(b"d3d11.dll") {
        Some("Direct3D 11")
    } else if lower(b"vulkan-1.dll") {
        Some("Vulkan")
    } else {
        None
    }
}

/// True for a 64-bit (x64) Windows PE image.
fn is_x64_pe(bytes: &[u8]) -> bool {
    if bytes.get(..2) != Some(b"MZ") {
        return false;
    }
    let Some(offset) = bytes
        .get(0x3c..0x40)
        .map(|b| u32::from_le_bytes(b.try_into().unwrap()) as usize)
    else {
        return false;
    };
    bytes.get(offset..offset + 4) == Some(b"PE\0\0")
        && bytes.get(offset + 4..offset + 6) == Some(&0x8664u16.to_le_bytes())
}

fn active_preset(root: &Path) -> Option<String> {
    let ini = fs::read_to_string(root.join(INI)).ok()?;
    let path = ini
        .lines()
        .find_map(|line| line.trim().strip_prefix("PresetPath="))?;
    let file = path.rsplit(['\\', '/']).next()?.trim_end_matches(".ini");
    PRESETS
        .iter()
        .find(|p| p.id == file)
        .map(|p| p.id.to_owned())
        .or(Some(file.to_owned()))
}

fn backups_dir(base: &Path) -> PathBuf {
    base.join("backups").join("reshade")
}

pub fn status(base: &Path, root: &Path) -> Status {
    let exe = fs::read(root.join("krypt.exe")).ok();
    let dll = fs::read(root.join(DLL)).ok();
    let manifest = read_manifest(root);
    let damaged = manifest
        .as_ref()
        .map(|m| {
            m.files
                .iter()
                .filter(|f| {
                    fs::read(root.join(&f.path))
                        .map(|b| sha256(&b) != f.sha256)
                        .unwrap_or(true)
                })
                .map(|f| f.path.clone())
                .collect()
        })
        .unwrap_or_default();
    let managed = manifest.is_some();
    let mut backups: Vec<String> = fs::read_dir(backups_dir(base))
        .map(|entries| {
            entries
                .flatten()
                .filter(|e| e.path().is_dir())
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .filter(|name| !name.starts_with('.'))
                .collect()
        })
        .unwrap_or_default();
    backups.sort_by(|a, b| b.cmp(a));
    Status {
        game_found: exe.is_some(),
        api: exe.as_deref().and_then(detect_api),
        installed: managed && dll.is_some(),
        installed_version: dll.as_deref().and_then(file_version),
        latest_version: VERSION,
        managed,
        foreign_dll: dll.is_some() && !managed,
        damaged,
        active_preset: active_preset(root),
        presets: PRESETS,
        backups,
    }
}

fn client() -> Result<Client> {
    Ok(Client::builder()
        .https_only(true)
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(600))
        .user_agent("Krypt Launcher")
        .build()?)
}

fn fetch(client: &Client, url: &str, what: &str, limit: u64) -> Result<Vec<u8>> {
    let problem = |error: &(dyn std::error::Error + 'static)| {
        anyhow::anyhow!(
            "Could not download {what}. {}",
            crate::runtimes::transfer_problem(error)
        )
    };
    let response = client
        .get(url)
        .send()
        .and_then(reqwest::blocking::Response::error_for_status)
        .map_err(|error| problem(&error))?;
    let mut bytes = Vec::new();
    response
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| problem(&error))?;
    ensure!(
        bytes.len() as u64 <= limit,
        "{what} is larger than expected"
    );
    Ok(bytes)
}

/// Finds `ReShade64.dll` inside the setup, which carries a zip archive after
/// its program code.
pub fn dll_from_setup(setup: &[u8]) -> Result<Vec<u8>> {
    let read = |data: &[u8]| -> Option<Vec<u8>> {
        let mut zip = ZipArchive::new(Cursor::new(data)).ok()?;
        let name = zip
            .file_names()
            .find(|n| {
                n.rsplit('/')
                    .next()
                    .is_some_and(|f| f.eq_ignore_ascii_case("ReShade64.dll"))
            })?
            .to_owned();
        let mut file = zip.by_name(&name).ok()?;
        let mut out = Vec::new();
        file.by_ref()
            .take(64 * 1024 * 1024)
            .read_to_end(&mut out)
            .ok()?;
        Some(out)
    };
    if let Some(dll) = read(setup) {
        return Ok(dll);
    }
    // The archive's offsets may count from its own start: locate it through
    // the end-of-central-directory record and read it from there.
    let eocd = setup
        .windows(4)
        .rposition(|w| w == b"PK\x05\x06")
        .context("The ReShade setup does not contain the ReShade files")?;
    let field = |at: usize| -> Option<u32> {
        Some(u32::from_le_bytes(
            setup.get(eocd + at..eocd + at + 4)?.try_into().ok()?,
        ))
    };
    let (size, offset) = (
        field(12).context("Unreadable ReShade setup")? as usize,
        field(16).context("Unreadable ReShade setup")? as usize,
    );
    let start = eocd
        .checked_sub(size + offset)
        .context("Unreadable ReShade setup")?;
    read(&setup[start..]).context("The ReShade setup does not contain ReShade64.dll")
}

fn check_dll(dll: &[u8]) -> Result<()> {
    ensure!(
        is_x64_pe(dll),
        "The downloaded ReShade is not a 64-bit Windows DLL; nothing was installed."
    );
    let version = file_version(dll).unwrap_or_default();
    ensure!(
        version.starts_with(VERSION),
        "The downloaded ReShade is version {version}, expected {VERSION}; nothing was installed."
    );
    Ok(())
}

fn preset_text(preset: &Preset) -> String {
    format!(
        "; {} {} - Krypt preset for ReShade\nPreprocessorDefinitions=\n{}",
        preset.name, preset.version, preset.body
    )
}

fn ini_text(preset_id: &str) -> String {
    format!(
        "[GENERAL]\nEffectSearchPaths=.\\reshade-shaders\\Shaders\\**\nTextureSearchPaths=.\\reshade-shaders\\Textures\\**\n\
PresetPath=.\\{PRESET_DIR}\\{preset_id}.ini\nPerformanceMode=1\n\n[INPUT]\nKeyOverlay=36,0,0,0\n\n[OVERLAY]\nTutorialProgress=4\n"
    )
}

fn find_preset(id: &str) -> Result<&'static Preset> {
    PRESETS
        .iter()
        .find(|p| p.id == id)
        .context("Unknown preset")
}

/// Copies whatever ReShade files exist now into `backups/reshade/<time>/`.
fn backup(base: &Path, root: &Path, reason: &str) -> Result<Option<String>> {
    let mut sources: Vec<PathBuf> = [DLL, INI, MANIFEST].iter().map(|n| root.join(n)).collect();
    if let Ok(entries) = fs::read_dir(root.join(PRESET_DIR)) {
        sources.extend(entries.flatten().map(|e| e.path()).filter(|p| p.is_file()));
    }
    sources.retain(|p| p.is_file());
    if sources.is_empty() {
        return Ok(None);
    }
    let dir = backups_dir(base);
    let mut id = now_secs().to_string();
    let mut n = 1;
    while dir.join(&id).exists() {
        n += 1;
        id = format!("{}-{n}", now_secs());
    }
    let partial = dir.join(format!(".partial-{id}"));
    let _ = fs::remove_dir_all(&partial);
    for source in &sources {
        let relative = source.strip_prefix(root).unwrap();
        let target = partial.join(relative);
        fs::create_dir_all(target.parent().unwrap()).context("Creating the backup folder")?;
        fs::copy(source, &target).with_context(|| format!("Backing up {}", relative.display()))?;
    }
    fs::write(partial.join("reason.txt"), reason)?;
    fs::rename(&partial, dir.join(&id)).context("Finishing the backup")?;
    log(
        base,
        &format!("ReShade backup {id} ({reason}): {} files", sources.len()),
    );
    Ok(Some(id))
}

/// Writes every file to a temporary name first and renames them into place
/// at the end, then records them in the manifest (last, so an interrupted
/// install never looks complete).
fn commit(root: &Path, files: &[(String, Vec<u8>)], version: &str) -> Result<()> {
    let mut staged = Vec::new();
    for (path, bytes) in files {
        let target = root.join(path);
        fs::create_dir_all(target.parent().unwrap())
            .with_context(|| format!("Creating the folder for {path}"))?;
        let temp = target.with_file_name(format!(
            ".{}.krypt-new",
            target.file_name().unwrap().to_string_lossy()
        ));
        fs::write(&temp, bytes).with_context(|| format!("Writing {path}"))?;
        staged.push((temp, target));
    }
    for (temp, target) in &staged {
        fs::rename(temp, target).with_context(|| {
            format!(
                "Replacing {} (close the game if it is running)",
                target.display()
            )
        })?;
    }
    let manifest = Manifest {
        version: version.to_owned(),
        installed: now_secs(),
        files: files
            .iter()
            .filter(|(path, _)| path != INI && !path.starts_with(PRESET_DIR))
            .map(|(path, bytes)| ManifestFile {
                path: path.clone(),
                sha256: sha256(bytes),
            })
            .collect(),
    };
    fs::write(root.join(MANIFEST), serde_json::to_vec_pretty(&manifest)?)
        .context("Writing the ReShade manifest")?;
    Ok(())
}

fn preset_files(active: &str) -> Vec<(String, Vec<u8>)> {
    let mut files: Vec<(String, Vec<u8>)> = PRESETS
        .iter()
        .map(|p| {
            (
                format!("{PRESET_DIR}/{}.ini", p.id),
                preset_text(p).into_bytes(),
            )
        })
        .collect();
    files.push((INI.to_owned(), ini_text(active).into_bytes()));
    files
}

/// Installs or repairs ReShade with the given preset. `replace_foreign`
/// must be true to replace a dxgi.dll that Krypt did not install (it is
/// backed up first).
pub fn install(base: &Path, root: &Path, preset: &str, replace_foreign: bool) -> Result<String> {
    find_preset(preset)?;
    ensure!(
        root.join("krypt.exe").is_file(),
        "krypt.exe was not found. Choose it on the Play page first."
    );
    let current = status(base, root);
    if current.foreign_dll && !replace_foreign {
        bail!(FOREIGN_DLL);
    }
    if current.installed
        && current.damaged.is_empty()
        && current
            .installed_version
            .as_deref()
            .is_some_and(|v| v.starts_with(VERSION))
    {
        // Already installed and intact: only switch the preset, no download.
        set_preset(base, root, preset)?;
        return Ok("already".into());
    }
    log(
        base,
        &format!("ReShade {VERSION} install started (preset {preset})"),
    );
    let client = client()?;
    let setup = fetch(&client, SETUP_URL, "ReShade", MAX_SETUP)?;
    if let Some(pin) = SETUP_SHA256 {
        ensure!(
            sha256(&setup) == pin,
            "The ReShade download does not match the official file; nothing was installed."
        );
    }
    let dll = dll_from_setup(&setup)?;
    check_dll(&dll)?;
    let mut files = vec![(DLL.to_owned(), dll)];
    for shader in SHADERS {
        let bytes = fetch(&client, shader.url, shader.target, 4 * 1024 * 1024)?;
        ensure!(
            sha256(&bytes) == shader.sha256,
            "{} does not match the expected file; nothing was installed.",
            shader.target
        );
        files.push((shader.target.to_owned(), bytes));
    }
    files.extend(preset_files(preset));
    backup(base, root, "before ReShade install")?;
    commit(root, &files, VERSION)?;
    log(
        base,
        &format!("ReShade {VERSION} installed ({} files)", files.len()),
    );
    Ok("installed".into())
}

pub fn set_preset(base: &Path, root: &Path, preset: &str) -> Result<()> {
    let chosen = find_preset(preset)?;
    ensure!(
        read_manifest(root).is_some(),
        "Install ReShade from Krypt first."
    );
    let dir = root.join(PRESET_DIR);
    fs::create_dir_all(&dir).context("Creating the presets folder")?;
    let file = dir.join(format!("{}.ini", chosen.id));
    if !file.is_file() {
        fs::write(&file, preset_text(chosen)).context("Writing the preset")?;
    }
    // Keep the player's own ReShade.ini settings; only point it at the preset.
    let ini = fs::read_to_string(root.join(INI)).unwrap_or_default();
    let line = format!("PresetPath=.\\{PRESET_DIR}\\{}.ini", chosen.id);
    let updated = if ini
        .lines()
        .any(|l| l.trim_start().starts_with("PresetPath="))
    {
        ini.lines()
            .map(|l| {
                if l.trim_start().starts_with("PresetPath=") {
                    line.as_str()
                } else {
                    l
                }
            })
            .collect::<Vec<_>>()
            .join("\n")
            + "\n"
    } else if ini.is_empty() {
        ini_text(chosen.id)
    } else if let Some(at) = ini.find("[GENERAL]") {
        let end = at + "[GENERAL]".len();
        format!("{}\n{line}{}", &ini[..end], &ini[end..])
    } else {
        format!("[GENERAL]\n{line}\n\n{ini}")
    };
    fs::write(root.join(INI), updated).context("Updating ReShade.ini")?;
    log(base, &format!("ReShade preset set to {}", chosen.id));
    Ok(())
}

/// Removes exactly the files Krypt installed, after backing them up.
pub fn uninstall(base: &Path, root: &Path) -> Result<()> {
    let manifest = read_manifest(root)
        .context("This ReShade was not installed by Krypt. Remove dxgi.dll next to krypt.exe yourself if you want it gone.")?;
    backup(base, root, "before ReShade uninstall")?;
    for file in &manifest.files {
        let path = root.join(&file.path);
        if path.is_file() {
            fs::remove_file(&path).with_context(|| {
                format!("Removing {} (close the game if it is running)", file.path)
            })?;
        }
    }
    let _ = fs::remove_file(root.join(INI));
    for preset in PRESETS {
        let _ = fs::remove_file(root.join(PRESET_DIR).join(format!("{}.ini", preset.id)));
    }
    for dir in [
        "reshade-shaders/Shaders/SweetFX",
        "reshade-shaders/Shaders",
        "reshade-shaders",
        PRESET_DIR,
    ] {
        let _ = fs::remove_dir(root.join(dir)); // only if empty
    }
    fs::remove_file(root.join(MANIFEST)).context("Removing the ReShade manifest")?;
    log(base, "ReShade uninstalled");
    Ok(())
}

/// Puts a backup back (after backing up the current files).
pub fn restore(base: &Path, root: &Path, id: &str) -> Result<()> {
    ensure!(
        !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit() || b == b'-'),
        "Unknown backup"
    );
    let dir = backups_dir(base).join(id);
    ensure!(dir.is_dir(), "Unknown backup");
    let mut files = Vec::new();
    for name in [DLL, INI, MANIFEST] {
        if let Ok(bytes) = fs::read(dir.join(name)) {
            files.push((name.to_owned(), bytes));
        }
    }
    if let Ok(entries) = fs::read_dir(dir.join(PRESET_DIR)) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            files.push((format!("{PRESET_DIR}/{name}"), fs::read(entry.path())?));
        }
    }
    ensure!(!files.is_empty(), "This backup is empty");
    backup(base, root, "before restore")?;
    for (path, bytes) in &files {
        let target = root.join(path);
        fs::create_dir_all(target.parent().unwrap())?;
        fs::write(&target, bytes)
            .with_context(|| format!("Restoring {path} (close the game if it is running)"))?;
    }
    if !files.iter().any(|(p, _)| p == MANIFEST) {
        // The backup predates Krypt's install: it is no longer Krypt-managed.
        let _ = fs::remove_file(root.join(MANIFEST));
    }
    log(base, &format!("ReShade backup {id} restored"));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn fake_dll(version_ms: u32) -> Vec<u8> {
        let mut bytes = vec![0u8; 0x80];
        bytes[..2].copy_from_slice(b"MZ");
        bytes[0x3c..0x40].copy_from_slice(&0x40u32.to_le_bytes());
        bytes[0x40..0x44].copy_from_slice(b"PE\0\0");
        bytes[0x44..0x46].copy_from_slice(&0x8664u16.to_le_bytes());
        bytes.extend(0xFEEF_04BDu32.to_le_bytes());
        bytes.extend(0x0001_0000u32.to_le_bytes());
        bytes.extend(version_ms.to_le_bytes());
        bytes.extend(0u32.to_le_bytes());
        bytes
    }

    fn setup_with(dll: &[u8], prefix: &[u8]) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file("ReShade64.dll", zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(dll).unwrap();
        let archive = zip.finish().unwrap().into_inner();
        [prefix, &archive].concat()
    }

    #[test]
    fn finds_the_dll_after_the_setup_program() {
        let dll = fake_dll((6 << 16) | 8);
        let setup = setup_with(&dll, b"MZ setup program bytes PK\x03\x04 not a real header");
        assert_eq!(dll_from_setup(&setup).unwrap(), dll);
        assert!(dll_from_setup(b"MZ nothing here").is_err());
    }

    #[test]
    fn dll_checks_version_and_architecture() {
        assert!(check_dll(&fake_dll((6 << 16) | 8)).is_ok());
        assert!(check_dll(&fake_dll((5 << 16) | 9)).is_err());
        let mut x86 = fake_dll((6 << 16) | 8);
        x86[0x44..0x46].copy_from_slice(&0x14cu16.to_le_bytes());
        assert!(check_dll(&x86).is_err());
    }

    #[test]
    fn detects_the_game_api() {
        assert_eq!(
            detect_api(b"..KERNEL32.dll..D3D12.dll..dxgi.dll"),
            Some("Direct3D 12")
        );
        assert_eq!(detect_api(b"nothing"), None);
    }

    #[test]
    fn presets_use_installed_shaders() {
        for preset in PRESETS {
            let techniques = preset
                .body
                .lines()
                .next()
                .unwrap()
                .strip_prefix("Techniques=")
                .unwrap();
            for entry in techniques.split(',') {
                let file = entry.split('@').nth(1).unwrap();
                assert!(
                    SHADERS
                        .iter()
                        .any(|s| s.target.ends_with(&format!("/{file}"))),
                    "{file}"
                );
                assert!(preset.body.contains(&format!("[{file}]")), "{file}");
            }
        }
    }

    #[test]
    fn install_layout_preset_switch_and_uninstall() {
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        fs::write(root.path().join("krypt.exe"), b"MZ d3d12.dll").unwrap();
        // A dxgi.dll Krypt did not install is reported and refused.
        fs::write(root.path().join(DLL), fake_dll((1 << 16) | 0)).unwrap();
        assert!(status(base.path(), root.path()).foreign_dll);
        let error = install(base.path(), root.path(), "sunset", false).unwrap_err();
        assert_eq!(error.to_string(), FOREIGN_DLL);
        assert!(uninstall(base.path(), root.path()).is_err());

        // Simulate a finished install without the network.
        backup(base.path(), root.path(), "test").unwrap();
        let mut files = vec![(DLL.to_owned(), fake_dll((6 << 16) | 8))];
        files.push((
            "reshade-shaders/Shaders/ReShade.fxh".into(),
            b"fxh".to_vec(),
        ));
        files.extend(preset_files("sunset"));
        commit(root.path(), &files, VERSION).unwrap();
        let now = status(base.path(), root.path());
        assert!(now.installed && now.managed && !now.foreign_dll && now.damaged.is_empty());
        assert_eq!(now.installed_version.as_deref(), Some("6.8.0.0"));
        assert_eq!(now.active_preset.as_deref(), Some("sunset"));
        assert_eq!(now.api, Some("Direct3D 12"));

        // Already installed: switching preset needs no download.
        assert_eq!(
            install(base.path(), root.path(), "clear", false).unwrap(),
            "already"
        );
        assert_eq!(
            status(base.path(), root.path()).active_preset.as_deref(),
            Some("clear")
        );
        let ini = fs::read_to_string(root.path().join(INI)).unwrap();
        assert!(
            ini.contains("KeyOverlay=36")
                && ini.contains("PresetPath=.\\reshade-presets\\clear.ini")
        );

        // A changed file shows as damaged.
        fs::write(
            root.path().join("reshade-shaders/Shaders/ReShade.fxh"),
            b"edited",
        )
        .unwrap();
        assert_eq!(
            status(base.path(), root.path()).damaged,
            vec!["reshade-shaders/Shaders/ReShade.fxh"]
        );

        uninstall(base.path(), root.path()).unwrap();
        let after = status(base.path(), root.path());
        assert!(
            !after.installed && !after.foreign_dll && !root.path().join("reshade-shaders").exists()
        );
        assert!(root.path().join("krypt.exe").is_file());
        assert!(after.backups.len() >= 2);

        // Restoring the first backup brings back the original dxgi.dll.
        let first = after.backups.last().unwrap().clone();
        restore(base.path(), root.path(), &first).unwrap();
        assert_eq!(
            fs::read(root.path().join(DLL)).unwrap(),
            fake_dll((1 << 16) | 0)
        );
        assert!(status(base.path(), root.path()).foreign_dll);
    }
}
