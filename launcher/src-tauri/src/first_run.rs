//! Guided first launch: read-only hints. Only the normal path checks decide
//! whether the game can start.
//!
//! Adapted from VODKA 0.7.6 `first_run.rs` (skuza, GPL-3.0-or-later). The
//! manifest is read with a small scanner instead of an XML crate.
use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
};

use crate::{Reply, config, reply};

/// Called before `Config::load` can migrate a saved config. A broken link or
/// an unreadable config is not a new installation.
pub fn no_config(path: &Path) -> bool {
    matches!(fs::symlink_metadata(path), Err(e) if e.kind() == std::io::ErrorKind::NotFound)
}

/// The game version shown beside the chosen folder, when it can be read.
#[tauri::command]
pub async fn inspect_game_dir(path: PathBuf) -> Reply<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || inspect(&path))
        .await
        .map_err(|e| e.to_string())?
}

fn inspect(path: &Path) -> Reply<Option<String>> {
    reply(config::validate_path("gameDir", path))?;
    Ok(image_version(&path.join(config::GAME_EXE)).or_else(|| manifest_version(path)))
}

// Same PE TimeDateStamp and SizeOfImage pair as larp-ultrawide's BUILDS.
// A display hint, not a substitute for the loader's full build check.
fn image_version(path: &Path) -> Option<String> {
    let mut exe = File::open(path).ok()?;
    let mut dos = [0; 64];
    exe.read_exact(&mut dos).ok()?;
    if !dos.starts_with(b"MZ") {
        return None;
    }
    let offset = u32::from_le_bytes(dos[60..].try_into().ok()?);
    exe.seek(SeekFrom::Start(offset.into())).ok()?;
    let mut pe = [0; 0x54];
    exe.read_exact(&mut pe).ok()?;
    let timestamp = u32::from_le_bytes(pe[8..12].try_into().ok()?);
    let size = u32::from_le_bytes(pe[0x50..].try_into().ok()?);
    (pe.starts_with(b"PE\0\0") && (timestamp, size) == (0x6AF783D4, 0xB06D000))
        .then(|| "1.0.2.1".to_owned())
}

fn manifest_version(path: &Path) -> Option<String> {
    let file = path.join("MicrosoftGame.Config");
    if !file.is_file() {
        return None;
    }
    // Only read the package identity near the start of the manifest.
    let mut text = String::new();
    File::open(file).ok()?.take(256 * 1024).read_to_string(&mut text).ok()?;
    let mut rest = text.as_str();
    loop {
        let tag = rest.find('<')?;
        rest = &rest[tag..];
        if let Some(comment) = rest.strip_prefix("<!--") {
            rest = &comment[comment.find("-->")? + 3..];
            continue;
        }
        let end = rest.find('>')?;
        let element = &rest[1..end];
        rest = &rest[end + 1..];
        let name = element.split(|c: char| c.is_whitespace() || c == '/').next()?;
        if name != "Identity" {
            continue;
        }
        let at = element.find("Version=")? + "Version=".len();
        let quote = element[at..].chars().next().filter(|c| *c == '"' || *c == '\'')?;
        let value = &element[at + 1..];
        let version = &value[..value.find(quote)?];
        let parts: Vec<&str> = version.split('.').collect();
        let valid = parts.len() == 4
            && parts.iter().all(|p| !p.is_empty() && p.bytes().all(|b| b.is_ascii_digit()) && p.parse::<u16>().is_ok());
        return valid.then(|| version.to_owned());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_missing_configuration_is_first_run() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("launcher-config.json");
        assert!(no_config(&path));
        fs::write(&path, b"{").unwrap();
        assert!(!no_config(&path));
    }

    #[test]
    fn inspection_never_guesses_an_unknown_version() {
        let temp = tempfile::tempdir().unwrap();
        let dir = temp.path();
        assert!(inspect(dir).is_err());
        let exe = dir.join(config::GAME_EXE);
        fs::write(&exe, b"MZ").unwrap();
        assert_eq!(inspect(dir).unwrap(), None);
        let manifest = dir.join("MicrosoftGame.Config");
        fs::write(&manifest, r#"<Game><Identity Version="unavailable"/></Game>"#).unwrap();
        assert_eq!(inspect(dir).unwrap(), None);
        fs::write(
            &manifest,
            r#"<Game><!-- <Identity Version="1.2.3.4"/> --><Identity Name="x" Version="2.3.4.5"/></Game>"#,
        )
        .unwrap();
        assert_eq!(inspect(dir).unwrap().as_deref(), Some("2.3.4.5"));
        let mut image = [0u8; 256];
        image[..2].copy_from_slice(b"MZ");
        image[60] = 0x80;
        image[0x80..0x84].copy_from_slice(b"PE\0\0");
        image[0x88..0x8c].copy_from_slice(&0x6AF783D4u32.to_le_bytes());
        image[0xd0..0xd4].copy_from_slice(&0xB06D000u32.to_le_bytes());
        fs::write(&exe, image).unwrap();
        assert_eq!(inspect(dir).unwrap().as_deref(), Some("1.0.2.1"));
    }
}
