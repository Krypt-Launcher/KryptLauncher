//! DLSS 5 (neural rendering) files.
//!
//! Two versions exist, as in VODKA 0.7.6: the NVIDIA-signed DLL for RTX 50
//! (`dlss/nvngx_dlssnr.dll`) and the unsigned openNR build for RTX 20/30/40
//! (`dlss-nr-compat/nvngx_dlssnr.dll`, which the runtime checks by SHA-256).
//! Both can be downloaded on request from the Components list
//! (`runtimes.rs`, `dlss-nr` and `dlss-nr-compat`). The player can also pick
//! a signed `nvngx_dlssnr.dll` that is already on their PC, for example one
//! that came with a game they own. Before such a file is used, it must:
//!
//! * be a 64-bit Windows DLL whose version resource says it is
//!   `nvngx_dlssnr.dll` (so a DLSS 4.5 or random DLL is never put in its place);
//! * carry a valid Authenticode signature from "NVIDIA Corporation"
//!   (checked by Windows itself; a modified or unsigned file is refused,
//!   Force Override or not).
//!
//! Placing it backs up the current DLSS files first (`dlss::backup`), writes
//! through a temporary file and a rename (never a half-written DLL), keeps a
//! verified copy for the per-game version history, and logs every step to
//! `logs/launcher-installs.log`. The game only uses the file once the player
//! switches DLSS 5 on, and the switch can be turned off at any time.

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::dlss;

/// Where the runtime looks for the file, relative to its folder.
pub const NR_PATH: &str = "dlss/nvngx_dlssnr.dll";
pub const NR_NAME: &str = "nvngx_dlssnr.dll";
/// The openNR build for RTX 20/30/40, beside the runtime and never on the NGX
/// search path of the signed file.
pub const COMPAT_PATH: &str = "dlss-nr-compat/nvngx_dlssnr.dll";
/// Its SHA-256, the same the runtime checks (`larp_gpu::dlss::nr::runtime`).
const COMPAT_SHA256: &str = "cdfa6c1ec784867182164c7836f324f087b5c9f374d0c9fe46f54999feabf3ed";
/// The company name the signing certificate must carry.
pub const SIGNER: &str = "NVIDIA Corporation";
/// DLSS 5 ships in the 310 branch or later. An older version needs Force Override.
const MIN_MAJOR: u32 = 310;
/// Larger files are refused before reading (the real DLL is far smaller).
const MAX_BYTES: u64 = 256 * 1024 * 1024;
/// Versions kept in the history store, per game.
const KEEP_VERSIONS: usize = 5;
const STATE_FILE: &str = "dlss5.json";
/// Beside the DLSS 5 file while it is switched on; holds the game key. The
/// launch command reads it (it has no access to the launcher's own folder).
pub const ON_MARKER: &str = "dlss/krypt-dlss5-on.txt";
/// The runtime's switch for DLSS 5 Neural Rendering, in `settings.ini`
/// (`larp_gpu::dlss::nr`). The runtime reads it; the launcher keeps it in step
/// with the player's switch on this page.
pub const NR_SETTING: &str = "neural_rendering";
/// Other NVIDIA files a player might pick by mistake.
const OTHER_COMPONENTS: &[&str] = &[
    "nvngx_dlss.dll",
    "nvngx_dlssd.dll",
    "nvngx_dlssg.dll",
    "nvngx.dll",
    "_nvngx.dll",
];

/// What the checks found about a candidate file.
#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Inspection {
    pub file_name: String,
    pub size: u64,
    pub sha256: String,
    pub version: Option<String>,
    pub original_name: Option<String>,
    pub signer: Option<String>,
    /// Blocking problems: the file cannot be used, even with Force Override.
    pub errors: Vec<String>,
    /// Problems Force Override may accept.
    pub warnings: Vec<String>,
}

/// One version that was placed for a game.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub version: Option<String>,
    pub sha256: String,
    pub added: u64,
    pub source_name: String,
    pub signer: String,
    pub forced: bool,
    /// The DLSS backup made just before this version was placed.
    pub backup_id: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GameProfile {
    /// The player switched DLSS 5 on for this game.
    pub enabled: bool,
    /// Newest first.
    pub history: Vec<HistoryEntry>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct State {
    pub games: BTreeMap<String, GameProfile>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub game_key: String,
    pub installed: Option<Inspection>,
    /// The openNR build for RTX 20/30/40 is in place and matches its hash.
    pub compat: bool,
    pub profile: GameProfile,
}

/// Result of checking the placed file a few seconds after writing it.
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Placed {
    Ok,
    /// Gone: most likely quarantined by the antivirus.
    Missing,
    /// Present but different from what was written.
    Changed,
}

/// Checks the signature of a file on disk. Swappable so tests can run on any OS.
pub type Verifier = fn(&Path) -> Result<String>;

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// A stable key for one build of the game: the executable's size and
/// modification time (hashing a multi-gigabyte file at every page open
/// would be far too slow). A game update gives a new key, so a new profile.
pub fn game_key(game_dir: &Path) -> String {
    let exe = game_dir.join(crate::config::GAME_EXE);
    match fs::metadata(&exe) {
        Ok(meta) => {
            let modified = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            format!("gta6-{}-{modified}", meta.len())
        }
        Err(_) => "gta6-unknown".to_owned(),
    }
}

/// True for a PE32+ image built for x86-64.
fn is_x64_pe(bytes: &[u8]) -> bool {
    if bytes.len() < 0x40 || &bytes[..2] != b"MZ" {
        return false;
    }
    let pe = u32::from_le_bytes(bytes[0x3c..0x40].try_into().unwrap()) as usize;
    bytes
        .get(pe..pe + 6)
        .is_some_and(|h| &h[..4] == b"PE\0\0" && h[4..6] == [0x64, 0x86])
}

/// Reads the `OriginalFilename` string of a DLL's version resource.
pub fn original_name(bytes: &[u8]) -> Option<String> {
    let key: Vec<u8> = "OriginalFilename\0"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    let at = bytes.windows(key.len()).position(|w| w == key.as_slice())?;
    // The value starts at the next 32-bit boundary after the key.
    let mut start = at + key.len();
    start += (4 - start % 4) % 4;
    let mut name = Vec::new();
    for pair in bytes.get(start..)?.chunks_exact(2).take(260) {
        let unit = u16::from_le_bytes([pair[0], pair[1]]);
        if unit == 0 {
            break;
        }
        name.push(unit);
    }
    let name = String::from_utf16(&name).ok()?;
    (!name.is_empty()).then_some(name)
}

fn major(version: &str) -> Option<u32> {
    version.split('.').next()?.parse().ok()
}

/// Runs every check on a candidate file without changing anything.
pub fn inspect(path: &Path, verify: Verifier) -> Result<(Inspection, Vec<u8>)> {
    let meta = fs::metadata(path).context("The file could not be read")?;
    ensure!(meta.is_file(), "That is not a file");
    ensure!(
        meta.len() <= MAX_BYTES,
        "The file is far too large to be a DLSS DLL"
    );
    let bytes = fs::read(path).context("The file could not be read")?;
    let mut errors = Vec::new();
    let mut warnings = Vec::new();

    if !is_x64_pe(&bytes) {
        errors.push("This is not a 64-bit Windows DLL.".to_owned());
    }
    let version = dlss::file_version(&bytes);
    let original = original_name(&bytes);
    // NVIDIA's DLSS 5 file carries a build number ("CL ...") as its
    // OriginalFilename, so the name is checked the other way round: a file
    // that says it is another NVIDIA component is refused, and a file that is
    // neither named nor labelled nvngx_dlssnr.dll needs Force Override.
    let picked_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_ascii_lowercase());
    let labelled = original
        .as_deref()
        .is_some_and(|n| n.eq_ignore_ascii_case(NR_NAME));
    let other = original
        .as_deref()
        .map(str::to_ascii_lowercase)
        .is_some_and(|n| OTHER_COMPONENTS.iter().any(|c| n == *c) || n.starts_with("sl."));
    if other {
        errors.push("This is not the DLSS 5 file (nvngx_dlssnr.dll).".to_owned());
    } else if !labelled && picked_name.as_deref() != Some(NR_NAME) {
        warnings.push("The file is not named nvngx_dlssnr.dll.".to_owned());
    }
    match version.as_deref().and_then(major) {
        Some(m) if m >= MIN_MAJOR => {}
        Some(_) => warnings.push("This version is older than the DLSS 5 branch (310).".to_owned()),
        None => warnings.push("The file has no readable version.".to_owned()),
    }
    let signer = match verify(path) {
        Ok(signer) if signer == SIGNER => Some(signer),
        Ok(signer) => {
            errors.push("This file is not signed by NVIDIA Corporation.".to_owned());
            Some(signer)
        }
        Err(_) => {
            errors.push("Windows found no valid NVIDIA signature on this file.".to_owned());
            None
        }
    };
    let inspection = Inspection {
        file_name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        size: bytes.len() as u64,
        sha256: sha256(&bytes),
        version,
        original_name: original,
        signer,
        errors,
        warnings,
    };
    Ok((inspection, bytes))
}

fn state_path(base: &Path) -> PathBuf {
    base.join(STATE_FILE)
}

pub fn load_state(base: &Path) -> State {
    fs::read_to_string(state_path(base))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save_state(base: &Path, state: &State) -> Result<()> {
    let path = state_path(base);
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(state)?).context("Saving the DLSS 5 settings")?;
    fs::rename(&temp, &path).context("Saving the DLSS 5 settings")
}

fn store_dir(base: &Path) -> PathBuf {
    base.join("backups").join("dlss5-versions")
}

fn store_path(base: &Path, sha: &str) -> PathBuf {
    store_dir(base).join(format!("{sha}.dll"))
}

/// Writes `bytes` to `target` through a temporary file and a rename.
fn write_atomic(target: &Path, bytes: &[u8]) -> Result<()> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| access_hint(e, parent))?;
    }
    let temp = target.with_extension("dll.krypt-new");
    fs::write(&temp, bytes).map_err(|e| access_hint(e, target))?;
    if let Err(error) = fs::rename(&temp, target) {
        let _ = fs::remove_file(&temp);
        return Err(access_hint(error, target));
    }
    Ok(())
}

/// Turns "access denied" into a message that says what to do.
fn access_hint(error: std::io::Error, path: &Path) -> anyhow::Error {
    if error.kind() == std::io::ErrorKind::PermissionDenied {
        anyhow::anyhow!(
            "ACCESS_DENIED: Windows refused to write in {}. Close the game, or restart Krypt as administrator.",
            path.display()
        )
    } else {
        anyhow::Error::new(error).context(format!("Writing {}", path.display()))
    }
}

pub fn status(base: &Path, root: &Path, game_key: &str, verify: Verifier) -> Status {
    let installed = root
        .join(NR_PATH)
        .is_file()
        .then(|| inspect(&root.join(NR_PATH), verify).ok().map(|(i, _)| i))
        .flatten();
    let profile = load_state(base)
        .games
        .get(game_key)
        .cloned()
        .unwrap_or_default();
    Status {
        game_key: game_key.to_owned(),
        installed,
        compat: compat_ready(root),
        profile,
    }
}

/// Places the player's file. `force` accepts warnings (an older or
/// unlabelled version), never errors (wrong file or no NVIDIA signature).
pub fn import(
    base: &Path,
    root: &Path,
    game_key: &str,
    source: &Path,
    force: bool,
    verify: Verifier,
) -> Result<HistoryEntry> {
    dlss::log(
        base,
        &format!("DLSS 5 import requested from {}", source.display()),
    );
    let (inspection, bytes) = inspect(source, verify).inspect_err(|e| {
        dlss::log(base, &format!("DLSS 5 import failed: {e:#}"));
    })?;
    if let Some(error) = inspection.errors.first() {
        dlss::log(base, &format!("DLSS 5 import refused: {error}"));
        bail!("{error} Nothing was changed.");
    }
    if !inspection.warnings.is_empty() && !force {
        dlss::log(
            base,
            &format!(
                "DLSS 5 import needs Force Override: {}",
                inspection.warnings.join(" ")
            ),
        );
        bail!("NEEDS_FORCE: {}", inspection.warnings.join(" "));
    }
    place(base, root, game_key, &inspection, &bytes, force)
}

fn place(
    base: &Path,
    root: &Path,
    game_key: &str,
    inspection: &Inspection,
    bytes: &[u8],
    forced: bool,
) -> Result<HistoryEntry> {
    let target = root.join(NR_PATH);
    if fs::read(&target).is_ok_and(|current| current == bytes) {
        dlss::log(base, "DLSS 5 file is already in place; nothing to do");
    }
    let backup_id = dlss::backup(base, root, "before DLSS 5 change")?.map(|b| b.id);

    // Keep a verified copy for the version history before touching the game.
    fs::create_dir_all(store_dir(base)).context("Creating the DLSS 5 history folder")?;
    let copy = store_path(base, &inspection.sha256);
    if !fs::read(&copy).is_ok_and(|b| sha256(&b) == inspection.sha256) {
        write_atomic(&copy, bytes)?;
    }

    write_atomic(&target, bytes)?;
    let written = fs::read(&target).context("Reading the placed file back")?;
    ensure!(
        sha256(&written) == inspection.sha256,
        "The placed file does not match the original; restore the backup from the DLSS page."
    );

    let entry = HistoryEntry {
        version: inspection.version.clone(),
        sha256: inspection.sha256.clone(),
        added: now_secs(),
        source_name: inspection.file_name.clone(),
        signer: inspection.signer.clone().unwrap_or_default(),
        forced,
        backup_id,
    };
    let mut state = load_state(base);
    let profile = state.games.entry(game_key.to_owned()).or_default();
    profile.history.retain(|h| h.sha256 != entry.sha256);
    profile.history.insert(0, entry.clone());
    profile.history.truncate(KEEP_VERSIONS);
    save_state(base, &state)?;
    prune_store(base, &state);
    dlss::log(
        base,
        &format!(
            "DLSS 5 placed: version {} sha256 {}{}",
            entry.version.as_deref().unwrap_or("?"),
            entry.sha256,
            if forced { " (Force Override)" } else { "" }
        ),
    );
    Ok(entry)
}

/// Deletes stored copies that no game's history mentions any more.
fn prune_store(base: &Path, state: &State) {
    let wanted: Vec<&str> = state
        .games
        .values()
        .flat_map(|g| g.history.iter().map(|h| h.sha256.as_str()))
        .collect();
    if let Ok(entries) = fs::read_dir(store_dir(base)) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            let sha = name.trim_end_matches(".dll");
            if !wanted.contains(&sha) {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
}

/// Puts back a version from the history. The stored copy is checked against
/// its hash and its signature again before use.
pub fn use_version(
    base: &Path,
    root: &Path,
    game_key: &str,
    sha: &str,
    verify: Verifier,
) -> Result<HistoryEntry> {
    ensure!(
        sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_hexdigit()),
        "Unknown version"
    );
    let state = load_state(base);
    let entry = state
        .games
        .get(game_key)
        .and_then(|g| g.history.iter().find(|h| h.sha256 == sha))
        .cloned()
        .context("This version is not in the history of this game")?;
    let copy = store_path(base, sha);
    let (inspection, bytes) = inspect(&copy, verify).context("The saved copy is missing")?;
    ensure!(
        inspection.sha256 == sha,
        "The saved copy is damaged; nothing was changed."
    );
    if let Some(error) = inspection.errors.first() {
        bail!("{error} Nothing was changed.");
    }
    let inspection = Inspection {
        file_name: entry.source_name.clone(),
        ..inspection
    };
    place(base, root, game_key, &inspection, &bytes, entry.forced)
}

/// Whether the openNR build for RTX 20/30/40 is in place, unchanged.
pub fn compat_ready(root: &Path) -> bool {
    fs::read(root.join(COMPAT_PATH)).is_ok_and(|bytes| sha256(&bytes) == COMPAT_SHA256)
}

/// Switches DLSS 5 on or off for a game. On needs a verified file in place:
/// the signed file, or the openNR build for RTX 20/30/40.
pub fn set_enabled(
    base: &Path,
    root: &Path,
    game_key: &str,
    on: bool,
    verify: Verifier,
) -> Result<()> {
    if on && !compat_ready(root) {
        let (inspection, _) =
            inspect(&root.join(NR_PATH), verify).context("Download or add a DLSS 5 file first")?;
        if let Some(error) = inspection.errors.first() {
            bail!("{error}");
        }
    }
    let marker = root.join(ON_MARKER);
    if on {
        write_atomic(&marker, game_key.as_bytes())?;
    } else if marker.exists() {
        fs::remove_file(&marker).map_err(|e| access_hint(e, &marker))?;
    }
    let mut state = load_state(base);
    state.games.entry(game_key.to_owned()).or_default().enabled = on;
    save_state(base, &state)?;
    dlss::log(
        base,
        &format!(
            "DLSS 5 switched {} for {game_key}",
            if on { "on" } else { "off" }
        ),
    );
    Ok(())
}

/// Writes the Neural Rendering switch into `settings.ini` in `data_dir`.
pub fn sync_setting(data_dir: &Path, on: bool) -> Result<()> {
    let mut changes = crate::settings::Values::new();
    changes.insert(
        NR_SETTING.to_owned(),
        if on { "on" } else { "off" }.to_owned(),
    );
    crate::settings::save(data_dir, &changes)
        .map(|_| ())
        .context("Could not write the DLSS 5 switch to settings.ini")
}

/// Turns DLSS 5 off and removes the file (backed up first).
pub fn remove(base: &Path, root: &Path, game_key: &str) -> Result<Option<String>> {
    let target = root.join(NR_PATH);
    let backup_id = dlss::backup(base, root, "before DLSS 5 removal")?.map(|b| b.id);
    for path in [target, root.join(COMPAT_PATH), root.join(ON_MARKER)] {
        if path.is_file() {
            fs::remove_file(&path).map_err(|e| access_hint(e, &path))?;
        }
    }
    let mut state = load_state(base);
    if let Some(profile) = state.games.get_mut(game_key) {
        profile.enabled = false;
    }
    save_state(base, &state)?;
    dlss::log(base, "DLSS 5 removed; backup kept");
    Ok(backup_id)
}

/// Checks the placed file again (called a few seconds after placing it, to
/// catch an antivirus quarantine).
pub fn check_placed(base: &Path, root: &Path, sha: &str) -> Placed {
    let result = match fs::read(root.join(NR_PATH)) {
        Err(_) => Placed::Missing,
        Ok(bytes) if sha256(&bytes) != sha => Placed::Changed,
        Ok(_) => Placed::Ok,
    };
    if result != Placed::Ok {
        dlss::log(
            base,
            &format!("DLSS 5 file check after placing: {result:?} (antivirus quarantine?)"),
        );
    }
    result
}

/// Whether the game should be started with DLSS 5: switched on for this
/// build of the game, and the file still in place.
pub fn wanted_at_launch(root: &Path, game_dir: &Path) -> bool {
    (root.join(NR_PATH).is_file() || compat_ready(root))
        && fs::read_to_string(root.join(ON_MARKER))
            .is_ok_and(|key| key.trim() == game_key(game_dir))
}

/// NVIDIA's driver ships the DLSS 5 file for the cards that support it.
/// Lists the copies in the driver store, newest folder first.
pub fn find_in_driver() -> Vec<PathBuf> {
    let Some(windows) = std::env::var_os("SystemRoot") else {
        return Vec::new();
    };
    let repo = PathBuf::from(windows)
        .join("System32")
        .join("DriverStore")
        .join("FileRepository");
    let mut found: Vec<(std::time::SystemTime, PathBuf)> = Vec::new();
    let Ok(entries) = fs::read_dir(&repo) else {
        return Vec::new();
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
        if !name.starts_with("nv") {
            continue;
        }
        // The file sits in the package folder or one level below it.
        let dir = entry.path();
        let mut candidates = vec![dir.join(NR_NAME)];
        if let Ok(sub) = fs::read_dir(&dir) {
            candidates.extend(
                sub.flatten()
                    .filter(|e| e.path().is_dir())
                    .map(|e| e.path().join(NR_NAME)),
            );
        }
        for path in candidates {
            if let Ok(meta) = fs::metadata(&path) {
                found.push((meta.modified().unwrap_or(std::time::UNIX_EPOCH), path));
            }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, p)| p).collect()
}

/// Windows' own Authenticode check, then the signer's company name.
#[cfg(windows)]
pub fn verify_signature(path: &Path) -> Result<String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Security::Cryptography::{
        CERT_NAME_SIMPLE_DISPLAY_TYPE, CertGetNameStringW,
    };
    use windows::Win32::Security::WinTrust::{
        WINTRUST_ACTION_GENERIC_VERIFY_V2, WINTRUST_DATA, WINTRUST_DATA_0, WINTRUST_FILE_INFO,
        WTD_CACHE_ONLY_URL_RETRIEVAL, WTD_CHOICE_FILE, WTD_REVOKE_NONE, WTD_STATEACTION_CLOSE,
        WTD_STATEACTION_VERIFY, WTD_UI_NONE, WTHelperGetProvSignerFromChain,
        WTHelperProvDataFromStateData, WinVerifyTrust,
    };
    use windows::core::PCWSTR;

    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut file = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: PCWSTR(wide.as_ptr()),
        ..Default::default()
    };
    let mut data = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        fdwRevocationChecks: WTD_REVOKE_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 { pFile: &mut file },
        dwStateAction: WTD_STATEACTION_VERIFY,
        dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        ..Default::default()
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    // SAFETY: `data` and `file` outlive both calls; the state is closed below.
    let status = unsafe { WinVerifyTrust(HWND(-1isize as _), &mut action, (&raw mut data).cast()) };
    let signer = (|| {
        if status != 0 {
            bail!(
                "the signature is missing or invalid (code {:#x})",
                status as u32
            );
        }
        // SAFETY: the state data is valid after a successful verify.
        unsafe {
            let provider = WTHelperProvDataFromStateData(data.hWVTStateData);
            ensure!(!provider.is_null(), "no signer information");
            let signer = WTHelperGetProvSignerFromChain(provider, 0, false, 0);
            ensure!(
                !signer.is_null() && (*signer).csCertChain > 0,
                "no signing certificate"
            );
            let cert = (*(*signer).pasCertChain).pCert;
            let mut name = [0u16; 256];
            let len = CertGetNameStringW(
                cert,
                CERT_NAME_SIMPLE_DISPLAY_TYPE,
                0,
                None,
                Some(&mut name),
            );
            ensure!(len > 1, "the certificate has no name");
            Ok(String::from_utf16_lossy(&name[..len as usize - 1]))
        }
    })();
    data.dwStateAction = WTD_STATEACTION_CLOSE;
    // SAFETY: closes the state opened above.
    unsafe {
        WinVerifyTrust(HWND(-1isize as _), &mut action, (&raw mut data).cast());
    }
    signer
}

#[cfg(not(windows))]
pub fn verify_signature(_path: &Path) -> Result<String> {
    bail!("signatures can only be checked on Windows")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nvidia(_: &Path) -> Result<String> {
        Ok(SIGNER.to_owned())
    }

    #[test]
    fn switch_drives_the_runtime_neural_rendering_setting() {
        let dir = tempfile::tempdir().unwrap();
        sync_setting(dir.path(), true).unwrap();
        assert_eq!(crate::settings::load(dir.path()).unwrap()[NR_SETTING], "on");
        sync_setting(dir.path(), false).unwrap();
        assert_eq!(
            crate::settings::load(dir.path()).unwrap()[NR_SETTING],
            "off"
        );
    }
    fn other(_: &Path) -> Result<String> {
        Ok("Someone Else".to_owned())
    }
    fn unsigned(_: &Path) -> Result<String> {
        bail!("no signature")
    }

    /// A minimal x64 PE with a version resource.
    fn fake_dll(major: u32, name: Option<&str>) -> Vec<u8> {
        let mut bytes = vec![0u8; 0x80];
        bytes[..2].copy_from_slice(b"MZ");
        bytes[0x3c..0x40].copy_from_slice(&0x40u32.to_le_bytes());
        bytes[0x40..0x44].copy_from_slice(b"PE\0\0");
        bytes[0x44..0x46].copy_from_slice(&[0x64, 0x86]);
        bytes.extend(0xFEEF_04BDu32.to_le_bytes());
        bytes.extend(0x0001_0000u32.to_le_bytes());
        bytes.extend(((major << 16) | 9).to_le_bytes());
        bytes.extend((16u32 << 16).to_le_bytes());
        bytes.extend([0u8; 40]);
        if let Some(name) = name {
            while bytes.len() % 4 != 0 {
                bytes.push(0);
            }
            bytes.extend(
                "OriginalFilename\0"
                    .encode_utf16()
                    .flat_map(u16::to_le_bytes),
            );
            while bytes.len() % 4 != 0 {
                bytes.push(0);
            }
            bytes.extend(
                name.encode_utf16()
                    .chain(Some(0))
                    .flat_map(u16::to_le_bytes),
            );
        }
        bytes
    }

    fn write(dir: &Path, name: &str, bytes: &[u8]) -> PathBuf {
        let path = dir.join(name);
        fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn reads_the_original_name() {
        assert_eq!(
            original_name(&fake_dll(310, Some(NR_NAME))).as_deref(),
            Some(NR_NAME)
        );
        assert_eq!(original_name(&fake_dll(310, None)), None);
    }

    #[test]
    fn refuses_unsigned_foreign_or_wrong_files() {
        let src = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        let good = write(src.path(), "a.dll", &fake_dll(310, Some(NR_NAME)));
        for verify in [other as Verifier, unsigned] {
            assert!(import(base.path(), root.path(), "g", &good, true, verify).is_err());
        }
        let wrong = write(src.path(), "b.dll", &fake_dll(310, Some("nvngx_dlss.dll")));
        assert!(import(base.path(), root.path(), "g", &wrong, true, nvidia).is_err());
        let text = write(src.path(), "c.dll", b"not a dll");
        assert!(import(base.path(), root.path(), "g", &text, true, nvidia).is_err());
        assert!(!root.path().join(NR_PATH).exists());
    }

    #[test]
    fn nvidia_build_label_is_accepted_under_its_real_name() {
        let src = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        let bytes = fake_dll(310, Some("CL 38718415"));
        let named = write(src.path(), NR_NAME, &bytes);
        assert!(import(base.path(), root.path(), "g", &named, false, nvidia).is_ok());
        let renamed = write(src.path(), "copy.dll", &bytes);
        let error = import(base.path(), root.path(), "g", &renamed, false, nvidia).unwrap_err();
        assert!(error.to_string().starts_with("NEEDS_FORCE"));
    }

    #[test]
    fn old_or_unlabelled_files_need_force_override() {
        let src = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        let old = write(src.path(), "old.dll", &fake_dll(300, Some(NR_NAME)));
        let error = import(base.path(), root.path(), "g", &old, false, nvidia).unwrap_err();
        assert!(error.to_string().starts_with("NEEDS_FORCE"));
        let entry = import(base.path(), root.path(), "g", &old, true, nvidia).unwrap();
        assert!(entry.forced);
        assert!(root.path().join(NR_PATH).is_file());
    }

    #[test]
    fn import_backs_up_keeps_history_and_rolls_back() {
        let src = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        let first = fake_dll(310, Some(NR_NAME));
        let mut second = fake_dll(311, Some(NR_NAME));
        second.push(7);
        let a = write(src.path(), "a.dll", &first);
        let b = write(src.path(), "b.dll", &second);

        let one = import(base.path(), root.path(), "g", &a, false, nvidia).unwrap();
        let two = import(base.path(), root.path(), "g", &b, false, nvidia).unwrap();
        assert!(
            two.backup_id.is_some(),
            "the first file was backed up before the second"
        );
        assert_eq!(fs::read(root.path().join(NR_PATH)).unwrap(), second);

        let state = status(base.path(), root.path(), "g", nvidia);
        assert_eq!(state.profile.history.len(), 2);
        assert_eq!(state.profile.history[0].sha256, two.sha256);

        use_version(base.path(), root.path(), "g", &one.sha256, nvidia).unwrap();
        assert_eq!(fs::read(root.path().join(NR_PATH)).unwrap(), first);
        assert_eq!(
            check_placed(base.path(), root.path(), &one.sha256),
            Placed::Ok
        );

        // Another game's profile is separate.
        assert!(use_version(base.path(), root.path(), "other", &one.sha256, nvidia).is_err());
        let log = fs::read_to_string(base.path().join("logs/launcher-installs.log")).unwrap();
        assert!(log.contains("DLSS 5 placed"));
    }

    #[test]
    fn switch_needs_a_file_and_removal_turns_it_off() {
        let src = tempfile::tempdir().unwrap();
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        assert!(set_enabled(base.path(), root.path(), "g", true, nvidia).is_err());
        let a = write(src.path(), "a.dll", &fake_dll(310, Some(NR_NAME)));
        let entry = import(base.path(), root.path(), "g", &a, false, nvidia).unwrap();
        set_enabled(base.path(), root.path(), "g", true, nvidia).unwrap();
        assert!(load_state(base.path()).games["g"].enabled);
        assert_eq!(
            fs::read_to_string(root.path().join(ON_MARKER)).unwrap(),
            "g"
        );

        fs::remove_file(root.path().join(NR_PATH)).unwrap();
        assert_eq!(
            check_placed(base.path(), root.path(), &entry.sha256),
            Placed::Missing
        );
        fs::write(root.path().join(NR_PATH), b"x").unwrap();
        assert_eq!(
            check_placed(base.path(), root.path(), &entry.sha256),
            Placed::Changed
        );

        let backup = remove(base.path(), root.path(), "g").unwrap();
        assert!(backup.is_some());
        assert!(!root.path().join(NR_PATH).exists());
        assert!(!root.path().join(ON_MARKER).exists());
        assert!(!load_state(base.path()).games["g"].enabled);
    }
}
