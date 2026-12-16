//! Quick play desktop shortcut (Settings › Game & folders), as in VODKA
//! 0.7.6: one click starts the game with the saved settings without
//! showing the launcher. The shortcut runs this launcher with [`ARG`].
//!
//! Only the shortcut Krypt made (its target, arguments and description)
//! is replaced or removed; any other file with that name is left alone.

use std::{
    path::{Path, PathBuf},
    process::Stdio,
};

use anyhow::{Context, Result, bail, ensure};
use serde::Serialize;

/// The argument that makes the launcher start the game and stay hidden.
pub const ARG: &str = "--play";
const NAME: &str = "Krypt - Jouer.lnk";
const DESCRIPTION: &str = "Play Krypt";

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    Created,
    Updated,
    Removed,
    Absent,
}

/// Whether this launcher was started by the quick play shortcut.
pub fn quick_play_requested() -> bool {
    std::env::args_os().skip(1).any(|arg| arg == ARG)
}

fn desktop() -> Result<PathBuf> {
    let profile = std::env::var_os("USERPROFILE").context("Could not locate the desktop folder")?;
    // A redirected desktop (OneDrive) is asked from Windows itself.
    let out = crate::process::command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", "[Environment]::GetFolderPath('Desktop')"])
        .stdin(Stdio::null())
        .output();
    let path = out
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
        .filter(|p| !p.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(profile).join("Desktop"));
    ensure!(path.is_dir(), "The desktop folder does not exist.");
    Ok(path)
}

/// Runs a short PowerShell script; values travel in environment variables,
/// never inside the script text.
fn shell(script: &str, link: &Path, exe: &Path) -> Result<String> {
    let out = crate::process::command("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script])
        .env("KRYPT_LNK", link)
        .env("KRYPT_EXE", exe)
        .env("KRYPT_ARG", ARG)
        .env("KRYPT_DESC", DESCRIPTION)
        .stdin(Stdio::null())
        .output()
        .context("Starting PowerShell")?;
    if !out.status.success() {
        bail!("{}", String::from_utf8_lossy(&out.stderr).trim());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_owned())
}

const READ: &str = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:KRYPT_LNK); \
    if ($s.TargetPath -eq $env:KRYPT_EXE -and $s.Arguments -eq $env:KRYPT_ARG -and $s.Description -eq $env:KRYPT_DESC) { 'ours' } else { 'other' }";
const WRITE: &str = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:KRYPT_LNK); \
    $s.TargetPath=$env:KRYPT_EXE; $s.Arguments=$env:KRYPT_ARG; $s.Description=$env:KRYPT_DESC; \
    $s.WorkingDirectory=(Split-Path -Parent $env:KRYPT_EXE); $s.IconLocation=($env:KRYPT_EXE + ',0'); $s.WindowStyle=1; $s.Save()";

pub fn edit(remove: bool) -> Result<Outcome> {
    let exe = std::env::current_exe().context("Could not locate the launcher.")?;
    let link = desktop()?.join(NAME);
    let exists = link.exists();
    if exists {
        ensure!(
            shell(READ, &link, &exe)? == "ours",
            "Another file or a customized shortcut already exists at {}. Rename it first.",
            link.display()
        );
    }
    if remove {
        if !exists {
            return Ok(Outcome::Absent);
        }
        std::fs::remove_file(&link).with_context(|| format!("Removing {}", link.display()))?;
        return Ok(Outcome::Removed);
    }
    shell(WRITE, &link, &exe).context("Writing the desktop shortcut")?;
    Ok(if exists { Outcome::Updated } else { Outcome::Created })
}
