//! NVIDIA DLSS page: the DLSS and Streamline files Krypt installs as runtimes,
//! their real file versions, and backups the player can restore.
//!
//! The files themselves are still downloaded and verified by `runtimes.rs`
//! (NVIDIA's own GitHub repositories, SHA-256 pinned). This module never
//! downloads anything. A backup is a dated folder under
//! `<launcher>/backups/dlss/` with a `manifest.json` holding each file's
//! SHA-256, so a restore can prove it put back exactly what was saved.

use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// The files the DLSS page manages, relative to the runtime folder.
pub const FILES: &[&str] = &[
    "dlss/nvngx_dlss.dll",
    "dlss/nvngx_dlssd.dll",
    "dlss/nvngx_dlssnr.dll",
    "streamline/nvngx_dlssg.dll",
    "streamline/sl.interposer.dll",
    "streamline/sl.common.dll",
    "streamline/sl.dlss_g.dll",
    "streamline/sl.reflex.dll",
    "streamline/sl.pcl.dll",
];

const KEEP_BACKUPS: usize = 10;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileInfo {
    pub path: &'static str,
    pub present: bool,
    pub version: Option<String>,
    pub size: Option<u64>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupFile {
    pub path: String,
    pub sha256: String,
    pub version: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Backup {
    pub id: String,
    pub created: u64,
    pub reason: String,
    pub files: Vec<BackupFile>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub files: Vec<FileInfo>,
    pub backups: Vec<Backup>,
}

/// Reads the file version (`a.b.c.d`) from a Windows DLL's VS_FIXEDFILEINFO.
/// Works on any OS: it only looks for the structure's signature.
pub fn file_version(bytes: &[u8]) -> Option<String> {
    const SIGNATURE: [u8; 4] = 0xFEEF_04BDu32.to_le_bytes();
    let at = bytes.windows(4).position(|w| w == SIGNATURE)?;
    let word = |offset: usize| -> Option<u32> {
        let start = at + offset;
        Some(u32::from_le_bytes(
            bytes.get(start..start + 4)?.try_into().ok()?,
        ))
    };
    // signature, struct version, then FileVersionMS and FileVersionLS.
    let (ms, ls) = (word(8)?, word(12)?);
    Some(format!(
        "{}.{}.{}.{}",
        ms >> 16,
        ms & 0xffff,
        ls >> 16,
        ls & 0xffff
    ))
}

fn sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

fn backups_dir(base: &Path) -> PathBuf {
    base.join("backups").join("dlss")
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Appends one line to `logs/launcher-installs.log`. Logging never fails the action.
pub fn log(base: &Path, line: &str) {
    let dir = base.join("logs");
    if fs::create_dir_all(&dir).is_err() {
        return;
    }
    if let Ok(mut file) = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("launcher-installs.log"))
    {
        let _ = writeln!(file, "[{}] {line}", now_secs());
    }
}

pub fn status(base: &Path, root: &Path) -> Status {
    let files = FILES
        .iter()
        .map(|&path| {
            let full = root.join(path);
            match fs::read(&full) {
                Ok(bytes) => FileInfo {
                    path,
                    present: true,
                    version: file_version(&bytes),
                    size: Some(bytes.len() as u64),
                },
                Err(_) => FileInfo {
                    path,
                    present: false,
                    version: None,
                    size: None,
                },
            }
        })
        .collect();
    Status {
        files,
        backups: list_backups(base),
    }
}

pub fn list_backups(base: &Path) -> Vec<Backup> {
    let Ok(entries) = fs::read_dir(backups_dir(base)) else {
        return Vec::new();
    };
    let mut backups: Vec<Backup> = entries
        .flatten()
        .filter_map(|entry| {
            let text = fs::read_to_string(entry.path().join("manifest.json")).ok()?;
            let backup: Backup = serde_json::from_str(&text).ok()?;
            (backup.id == entry.file_name().to_string_lossy()).then_some(backup)
        })
        .collect();
    backups.sort_by(|a, b| b.created.cmp(&a.created).then(b.id.cmp(&a.id)));
    backups
}

/// Copies the DLSS files that exist into a new dated backup. Returns `None`
/// when there is nothing to back up.
pub fn backup(base: &Path, root: &Path, reason: &str) -> Result<Option<Backup>> {
    let present: Vec<(&str, Vec<u8>)> = FILES
        .iter()
        .filter_map(|&path| fs::read(root.join(path)).ok().map(|bytes| (path, bytes)))
        .collect();
    if present.is_empty() {
        return Ok(None);
    }
    let created = now_secs();
    let dir = backups_dir(base);
    fs::create_dir_all(&dir).context("Creating the backups folder")?;
    let mut id = created.to_string();
    let mut n = 1;
    while dir.join(&id).exists() {
        n += 1;
        id = format!("{created}-{n}");
    }
    // Write into a temporary folder and rename it at the end, so an
    // interrupted backup never looks like a complete one.
    let partial = dir.join(format!(".partial-{id}"));
    let _ = fs::remove_dir_all(&partial);
    let mut files = Vec::new();
    for (path, bytes) in &present {
        let target = partial.join(path);
        fs::create_dir_all(target.parent().unwrap()).context("Creating the backup folder")?;
        fs::write(&target, bytes).with_context(|| format!("Backing up {path}"))?;
        files.push(BackupFile {
            path: path.to_string(),
            sha256: sha256(bytes),
            version: file_version(bytes),
        });
    }
    let backup = Backup {
        id: id.clone(),
        created,
        reason: reason.to_owned(),
        files,
    };
    fs::write(
        partial.join("manifest.json"),
        serde_json::to_vec_pretty(&backup)?,
    )
    .context("Writing the backup manifest")?;
    fs::rename(&partial, dir.join(&id)).context("Finishing the backup")?;
    prune(base);
    log(
        base,
        &format!("DLSS backup {id} ({reason}): {} files", backup.files.len()),
    );
    Ok(Some(backup))
}

fn prune(base: &Path) {
    for old in list_backups(base).into_iter().skip(KEEP_BACKUPS) {
        let _ = fs::remove_dir_all(backups_dir(base).join(&old.id));
    }
}

/// Puts a backup's files back. The current files are backed up first, and
/// every restored file is checked against the manifest.
pub fn restore(base: &Path, root: &Path, id: &str) -> Result<Backup> {
    ensure!(
        !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit() || b == b'-'),
        "Unknown backup"
    );
    let dir = backups_dir(base).join(id);
    let text = fs::read_to_string(dir.join("manifest.json")).context("Reading the backup")?;
    let chosen: Backup = serde_json::from_str(&text).context("Reading the backup")?;
    // Check the whole backup before touching anything.
    let mut payload = Vec::new();
    for file in &chosen.files {
        ensure!(
            FILES.contains(&file.path.as_str()),
            "The backup lists an unexpected file"
        );
        let bytes = fs::read(dir.join(&file.path))
            .with_context(|| format!("The backup is missing {}", file.path))?;
        if sha256(&bytes) != file.sha256 {
            bail!(
                "The backup copy of {} is damaged; nothing was changed.",
                file.path
            );
        }
        payload.push((file.path.clone(), bytes));
    }
    backup(base, root, "before restore")?;
    for (path, bytes) in &payload {
        let target = root.join(path);
        fs::create_dir_all(target.parent().unwrap())
            .with_context(|| format!("Creating the folder for {path}"))?;
        let temp = target.with_extension("dll.krypt-restore");
        fs::write(&temp, bytes).with_context(|| format!("Restoring {path}"))?;
        fs::rename(&temp, &target)
            .with_context(|| format!("Restoring {path} (close the game if it is running)"))?;
    }
    log(base, &format!("DLSS restore {id}: {} files", payload.len()));
    Ok(chosen)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_dll(ms: u32, ls: u32) -> Vec<u8> {
        let mut bytes = b"MZ fake header ".to_vec();
        bytes.extend(0xFEEF_04BDu32.to_le_bytes());
        bytes.extend(0x0001_0000u32.to_le_bytes());
        bytes.extend(ms.to_le_bytes());
        bytes.extend(ls.to_le_bytes());
        bytes.extend([0u8; 40]);
        bytes
    }

    #[test]
    fn reads_the_file_version() {
        let dll = fake_dll((310 << 16) | 9, 16 << 16);
        assert_eq!(file_version(&dll).as_deref(), Some("310.9.16.0"));
        assert_eq!(file_version(b"no version here"), None);
    }

    #[test]
    fn backup_and_restore_round_trip() {
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        assert!(backup(base.path(), root.path(), "test").unwrap().is_none());

        fs::create_dir_all(root.path().join("dlss")).unwrap();
        let old = fake_dll((310 << 16) | 9, 16 << 16);
        fs::write(root.path().join("dlss/nvngx_dlss.dll"), &old).unwrap();
        let saved = backup(base.path(), root.path(), "before update")
            .unwrap()
            .unwrap();
        assert_eq!(saved.files.len(), 1);
        assert_eq!(saved.files[0].version.as_deref(), Some("310.9.16.0"));

        fs::write(
            root.path().join("dlss/nvngx_dlss.dll"),
            fake_dll(311 << 16, 0),
        )
        .unwrap();
        restore(base.path(), root.path(), &saved.id).unwrap();
        assert_eq!(
            fs::read(root.path().join("dlss/nvngx_dlss.dll")).unwrap(),
            old
        );
        // The restore itself saved the newer file first.
        assert_eq!(list_backups(base.path()).len(), 2);
        let log = fs::read_to_string(base.path().join("logs/launcher-installs.log")).unwrap();
        assert!(log.contains("DLSS restore"));
    }

    #[test]
    fn a_damaged_backup_changes_nothing() {
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        fs::create_dir_all(root.path().join("dlss")).unwrap();
        fs::write(root.path().join("dlss/nvngx_dlss.dll"), fake_dll(1, 1)).unwrap();
        let saved = backup(base.path(), root.path(), "x").unwrap().unwrap();
        let copy = backups_dir(base.path())
            .join(&saved.id)
            .join("dlss/nvngx_dlss.dll");
        fs::write(&copy, b"broken").unwrap();
        fs::write(root.path().join("dlss/nvngx_dlss.dll"), b"current").unwrap();
        assert!(restore(base.path(), root.path(), &saved.id).is_err());
        assert_eq!(
            fs::read(root.path().join("dlss/nvngx_dlss.dll")).unwrap(),
            b"current"
        );
        assert!(restore(base.path(), root.path(), "../etc").is_err());
    }

    #[test]
    fn old_backups_are_pruned() {
        let base = tempfile::tempdir().unwrap();
        let root = tempfile::tempdir().unwrap();
        fs::create_dir_all(root.path().join("dlss")).unwrap();
        fs::write(root.path().join("dlss/nvngx_dlss.dll"), b"x").unwrap();
        for _ in 0..(KEEP_BACKUPS + 3) {
            backup(base.path(), root.path(), "x").unwrap();
        }
        assert_eq!(list_backups(base.path()).len(), KEEP_BACKUPS);
    }
}
