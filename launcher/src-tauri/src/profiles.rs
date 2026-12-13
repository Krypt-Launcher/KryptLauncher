//! Player profiles: several people playing on one PC.
//!
//! Each profile has its own game saves, trophies, statistics and in-game
//! name. The first profile ("main") keeps every path Krypt used before
//! profiles existed, so nothing moves for existing players:
//!
//! * launcher data (trophies, stats): `base` for main, else
//!   `base/profiles/<id>`;
//! * game saves: the runtime's usual folder for main, else
//!   `<data>/<title>/profiles/<id>/saves`, passed to the game in
//!   `LARP_SAVES_DIR`;
//! * in-game name: `LARP_GAMERTAG`.
//!
//! Deleting a profile moves its folders to `profiles/_deleted/` (nothing is
//! erased), and the main profile cannot be deleted.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};

const FILE: &str = "profiles.json";
pub const MAIN: &str = "main";
const MAX_PROFILES: usize = 8;
/// Xbox gamertags are at most 15 characters.
const MAX_NAME: usize = 15;
const COLORS: [&str; 6] = [
    "#ff4f8b", "#4f8bff", "#2fbf71", "#ffb347", "#9b5cff", "#2de2e6",
];

static LOCK: Mutex<()> = Mutex::new(());
static BASE: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

/// Remembers the launcher data folder, for code that has no state handle
/// (preparing the game command, importing saves).
pub fn set_base(base: &Path) {
    let _ = BASE.set(base.to_path_buf());
}

/// The active profile, when the launcher data folder is known.
pub fn active() -> Option<Profile> {
    BASE.get().map(|base| load(base).active().clone())
}

/// Folder that holds `saves/` for the active profile, inside a title's data
/// folder: the title folder itself for main.
pub fn title_saves_parent(title_dir: &Path) -> PathBuf {
    match active() {
        Some(p) if p.id != MAIN => title_dir.join("profiles").join(p.id),
        _ => title_dir.to_path_buf(),
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub color: String,
    pub created: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Profiles {
    pub active: String,
    pub profiles: Vec<Profile>,
}

impl Default for Profiles {
    fn default() -> Self {
        Profiles {
            active: MAIN.into(),
            profiles: vec![Profile {
                id: MAIN.into(),
                name: default_name(),
                color: COLORS[0].into(),
                created: now(),
            }],
        }
    }
}

impl Profiles {
    pub fn active(&self) -> &Profile {
        self.profiles
            .iter()
            .find(|p| p.id == self.active)
            .unwrap_or(&self.profiles[0])
    }
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// The Windows user name, as a first profile name.
fn default_name() -> String {
    std::env::var("USERNAME")
        .ok()
        .and_then(|n| clean_name(&n).ok())
        .unwrap_or_else(|| "Player 1".into())
}

/// Trims and checks a profile name: 1 to 15 printable characters.
pub fn clean_name(name: &str) -> Result<String> {
    let name: String = name.trim().chars().filter(|c| !c.is_control()).collect();
    ensure!(!name.is_empty(), "Give the profile a name.");
    ensure!(
        name.chars().count() <= MAX_NAME,
        "A profile name has at most 15 characters."
    );
    Ok(name)
}

pub fn load(base: &Path) -> Profiles {
    let mut p: Profiles = fs::read_to_string(base.join(FILE))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default();
    if !p.profiles.iter().any(|x| x.id == MAIN) {
        p.profiles.insert(0, Profiles::default().profiles.remove(0));
    }
    if !p.profiles.iter().any(|x| x.id == p.active) {
        p.active = MAIN.into();
    }
    p
}

fn save(base: &Path, p: &Profiles) -> Result<()> {
    fs::create_dir_all(base).with_context(|| format!("Could not create {}", base.display()))?;
    let path = base.join(FILE);
    let temp = base.join(format!("{FILE}.tmp"));
    fs::write(&temp, serde_json::to_vec_pretty(p)?)
        .with_context(|| format!("Could not write {}", temp.display()))?;
    fs::rename(&temp, &path).with_context(|| format!("Could not save {}", path.display()))
}

/// Launcher data folder of a profile.
pub fn dir_of(base: &Path, id: &str) -> PathBuf {
    if id == MAIN {
        base.to_path_buf()
    } else {
        base.join("profiles").join(id)
    }
}

/// Launcher data folder of the active profile (trophies, statistics).
pub fn root(base: &Path) -> PathBuf {
    dir_of(base, &load(base).active)
}

/// Game saves folder for a non-main profile; `None` for main (the runtime
/// keeps its usual folder).
pub fn saves_dir(title_dir: &Path, id: &str) -> Option<PathBuf> {
    (id != MAIN).then(|| title_dir.join("profiles").join(id).join("saves"))
}

pub fn create(base: &Path, name: &str) -> Result<Profiles> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let name = clean_name(name)?;
    let mut p = load(base);
    ensure!(
        p.profiles.len() < MAX_PROFILES,
        "Krypt keeps up to 8 profiles."
    );
    ensure!(
        !p.profiles
            .iter()
            .any(|x| x.name.eq_ignore_ascii_case(&name)),
        "A profile already has this name."
    );
    let mut n = p.profiles.len();
    let id = loop {
        let id = format!("p{n}");
        if !p.profiles.iter().any(|x| x.id == id) && !dir_of(base, &id).exists() {
            break id;
        }
        n += 1;
    };
    let color = COLORS[p.profiles.len() % COLORS.len()].to_string();
    p.profiles.push(Profile {
        id,
        name,
        color,
        created: now(),
    });
    save(base, &p)?;
    Ok(p)
}

pub fn rename(base: &Path, id: &str, name: &str) -> Result<Profiles> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let name = clean_name(name)?;
    let mut p = load(base);
    ensure!(
        !p.profiles
            .iter()
            .any(|x| x.id != id && x.name.eq_ignore_ascii_case(&name)),
        "A profile already has this name."
    );
    match p.profiles.iter_mut().find(|x| x.id == id) {
        Some(profile) => profile.name = name,
        None => bail!("This profile no longer exists."),
    }
    save(base, &p)?;
    Ok(p)
}

/// Makes `id` the active profile. The caller checks the game is not running.
pub fn switch(base: &Path, id: &str) -> Result<Profiles> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut p = load(base);
    ensure!(
        p.profiles.iter().any(|x| x.id == id),
        "This profile no longer exists."
    );
    p.active = id.into();
    save(base, &p)?;
    Ok(p)
}

/// Moves the profile's folders aside (never erased) and forgets it.
pub fn delete(base: &Path, title_dir: Option<&Path>, id: &str) -> Result<Profiles> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    ensure!(id != MAIN, "The first profile cannot be deleted.");
    let mut p = load(base);
    ensure!(
        p.profiles.iter().any(|x| x.id == id),
        "This profile no longer exists."
    );
    let stamp = now();
    let park = |from: PathBuf, parent: &Path| -> Result<()> {
        if from.exists() {
            let to = parent
                .join("profiles")
                .join("_deleted")
                .join(format!("{id}-{stamp}"));
            fs::create_dir_all(to.parent().unwrap())?;
            fs::rename(&from, &to)
                .with_context(|| format!("Could not move {} aside", from.display()))?;
        }
        Ok(())
    };
    park(dir_of(base, id), base)?;
    if let Some(title) = title_dir {
        park(title.join("profiles").join(id), title)?;
    }
    p.profiles.retain(|x| x.id != id);
    if p.active == id {
        p.active = MAIN.into();
    }
    save(base, &p)?;
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn main_keeps_old_paths() {
        let dir = tempfile::tempdir().unwrap();
        let p = load(dir.path());
        assert_eq!(p.active, MAIN);
        assert_eq!(root(dir.path()), dir.path());
        assert_eq!(saves_dir(Path::new("t"), MAIN), None);
    }

    #[test]
    fn create_switch_rename_delete() {
        let dir = tempfile::tempdir().unwrap();
        let title = dir.path().join("data").join("T");
        let p = create(dir.path(), "  Léa ").unwrap();
        let lea = p.profiles[1].clone();
        assert_eq!(lea.name, "Léa");
        assert!(create(dir.path(), "léa").is_err());
        assert!(create(dir.path(), "").is_err());
        assert!(create(dir.path(), "a name far too long").is_err());
        switch(dir.path(), &lea.id).unwrap();
        assert_eq!(root(dir.path()), dir.path().join("profiles").join(&lea.id));
        fs::create_dir_all(root(dir.path())).unwrap();
        fs::write(root(dir.path()).join("x"), "1").unwrap();
        let saves = saves_dir(&title, &lea.id).unwrap();
        fs::create_dir_all(&saves).unwrap();
        rename(dir.path(), &lea.id, "Lea2").unwrap();
        assert!(delete(dir.path(), Some(&title), MAIN).is_err());
        let p = delete(dir.path(), Some(&title), &lea.id).unwrap();
        assert_eq!(p.active, MAIN);
        assert_eq!(p.profiles.len(), 1);
        assert!(!saves.exists());
        let parked: Vec<_> = fs::read_dir(dir.path().join("profiles").join("_deleted"))
            .unwrap()
            .collect();
        assert_eq!(parked.len(), 1);
        assert_eq!(
            fs::read_dir(title.join("profiles").join("_deleted"))
                .unwrap()
                .count(),
            1
        );
    }
}
