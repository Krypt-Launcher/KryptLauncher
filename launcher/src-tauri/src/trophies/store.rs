//! Trophy progress on disk, per game.
//!
//! `<launcher>/trophies/<game>/progress.json` holds the progress wrapped in
//! an envelope with its SHA-256, written through a temporary file and one
//! rename, so a crash leaves either the old or the new file, never half of
//! one. Every change first copies the current file into `backups/` (the
//! newest `KEEP_BACKUPS` are kept). A file whose checksum does not match is
//! set aside and the newest valid backup is used instead.

use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Path, PathBuf},
};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use super::db::{Grade, TrophyList};

pub const SCHEMA: u32 = 1;
const KEEP_BACKUPS: usize = 20;

/// Where an unlock came from. Only `Game` and `Rule` count in statistics.
#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    /// Reported by the game itself, through the runtime.
    Game,
    /// A trigger rule the player set up.
    Rule,
    /// Forced in Trophy Debug mode.
    Debug,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Unlock {
    /// Unix seconds.
    pub at: u64,
    pub source: Source,
    /// Total play time (seconds) when it unlocked, when known.
    #[serde(default)]
    pub playtime: Option<u64>,
}

#[derive(Clone, Copy, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    #[default]
    Hybrid,
    Ps5,
    Xbox,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub mode: Mode,
    pub notifications: bool,
    pub sound: bool,
    pub hunter_mode: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            mode: Mode::Hybrid,
            notifications: true,
            sound: true,
            hunter_mode: false,
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub schema: u32,
    pub game: String,
    pub unlocked: BTreeMap<String, Unlock>,
    #[serde(default)]
    pub settings: Settings,
    /// Hints revealed in Trophy Hunter mode: trophy id -> levels shown (1..=3).
    #[serde(default)]
    pub hints: BTreeMap<String, u8>,
    /// Total play time measured by the launcher, in seconds.
    #[serde(default)]
    pub playtime: u64,
    /// How far the runtime's event file has been read, in bytes.
    #[serde(default)]
    pub events_offset: u64,
    /// The game's own achievement ids seen so far (see [`XboxAchievements`]).
    #[serde(default)]
    pub xbox: XboxAchievements,
}

/// What the launcher knows of the game's own achievement ids.
///
/// The game reports its achievements in a sync: one `AchievementUpdate`
/// per earned achievement, about one a second, when a save loads. A sync is
/// the save's whole list, so it replaces [`current`](Self::current) and is
/// recorded without a notification: loading another save, older or further
/// on, never announces anything. An id reported outside a sync and not in
/// the current list is a new achievement.
#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct XboxAchievements {
    /// Every game achievement id ever seen -> when it was first seen.
    #[serde(default)]
    pub seen: BTreeMap<String, XboxSeen>,
    /// The ids the loaded save has earned: its last sync and every new id
    /// since.
    #[serde(default)]
    pub current: BTreeSet<String>,
    /// A sync is under way.
    #[serde(default)]
    pub syncing: bool,
    /// The next report starts a sync (the game just started).
    #[serde(default)]
    pub fresh: bool,
    /// When the last report came (Unix seconds).
    #[serde(default)]
    pub last_report: u64,
    /// Game achievement id -> Krypt trophy id, linked by the player in
    /// Trophy Debug mode (the built-in list's `xboxId` comes first).
    #[serde(default)]
    pub links: BTreeMap<String, String>,
}

/// Reports further apart than this (seconds) are not the same sync.
pub const SYNC_GAP: u64 = 5;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct XboxSeen {
    /// Unix seconds.
    pub first: u64,
    /// First seen in a sync: earned before, not while playing.
    pub baseline: bool,
}

#[derive(Serialize, Deserialize)]
struct Envelope {
    sha256: String,
    progress: Progress,
}

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BackupInfo {
    pub id: String,
    pub created: u64,
    pub unlocked: usize,
}

/// What loading found, so the page can say when it had to recover.
#[derive(Debug)]
pub struct Loaded {
    pub progress: Progress,
    /// Set when the main file was damaged and this backup was used.
    pub recovered_from: Option<String>,
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn checksum(progress: &Progress) -> String {
    let bytes = serde_json::to_vec(progress).expect("progress serializes");
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

pub fn game_dir(base: &Path, game: &str) -> PathBuf {
    base.join("trophies").join(game)
}

fn main_file(base: &Path, game: &str) -> PathBuf {
    game_dir(base, game).join("progress.json")
}

fn backups_dir(base: &Path, game: &str) -> PathBuf {
    game_dir(base, game).join("backups")
}

/// Reads and checks one envelope file.
fn read_envelope(path: &Path) -> Result<Progress> {
    let text = fs::read_to_string(path)?;
    let envelope: Envelope = serde_json::from_str(&text).context("not a progress file")?;
    ensure!(
        checksum(&envelope.progress) == envelope.sha256,
        "checksum mismatch"
    );
    ensure!(
        envelope.progress.schema == SCHEMA,
        "unsupported progress format"
    );
    Ok(envelope.progress)
}

fn envelope_text(progress: &Progress) -> String {
    serde_json::to_string_pretty(&Envelope {
        sha256: checksum(progress),
        progress: progress.clone(),
    })
    .expect("progress serializes")
}

pub fn fresh(game: &str) -> Progress {
    Progress {
        schema: SCHEMA,
        game: game.to_owned(),
        ..Default::default()
    }
}

pub fn load(base: &Path, game: &str) -> Loaded {
    let path = main_file(base, game);
    if !path.exists() {
        return Loaded {
            progress: fresh(game),
            recovered_from: None,
        };
    }
    match read_envelope(&path) {
        Ok(progress) if progress.game == game => Loaded {
            progress,
            recovered_from: None,
        },
        _ => {
            // Keep the damaged file for inspection, then fall back.
            let aside = path.with_file_name(format!("progress.damaged-{}.json", now_secs()));
            let _ = fs::rename(&path, &aside);
            crate::dlss::log(
                base,
                &format!(
                    "Trophies: {game} progress was damaged; set aside as {}",
                    aside.display()
                ),
            );
            for backup in list_backups(base, game) {
                let file = backups_dir(base, game).join(format!("{}.json", backup.id));
                if let Ok(progress) = read_envelope(&file) {
                    let _ = write_main(base, game, &progress);
                    crate::dlss::log(
                        base,
                        &format!(
                            "Trophies: {game} progress restored from backup {}",
                            backup.id
                        ),
                    );
                    return Loaded {
                        progress,
                        recovered_from: Some(backup.id),
                    };
                }
            }
            Loaded {
                progress: fresh(game),
                recovered_from: Some(String::new()),
            }
        }
    }
}

fn write_main(base: &Path, game: &str, progress: &Progress) -> Result<()> {
    let path = main_file(base, game);
    fs::create_dir_all(path.parent().unwrap()).context("Creating the trophies folder")?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, envelope_text(progress)).context("Saving trophy progress")?;
    fs::rename(&temp, &path).context("Saving trophy progress")
}

/// Copies the current valid file into `backups/`.
fn backup_current(base: &Path, game: &str) -> Result<Option<String>> {
    let path = main_file(base, game);
    let Ok(progress) = read_envelope(&path) else {
        return Ok(None);
    };
    let dir = backups_dir(base, game);
    fs::create_dir_all(&dir).context("Creating the trophy backups folder")?;
    let created = now_secs();
    let mut id = created.to_string();
    let mut n = 1;
    while dir.join(format!("{id}.json")).exists() {
        n += 1;
        id = format!("{created}-{n}");
    }
    fs::write(dir.join(format!("{id}.json")), envelope_text(&progress))
        .context("Backing up trophy progress")?;
    for old in list_backups(base, game).into_iter().skip(KEEP_BACKUPS) {
        let _ = fs::remove_file(dir.join(format!("{}.json", old.id)));
    }
    Ok(Some(id))
}

/// Saves `progress`, backing up the previous file first.
pub fn save(base: &Path, progress: &Progress) -> Result<()> {
    backup_current(base, &progress.game)?;
    write_main(base, &progress.game, progress)
}

/// Saves without a backup: for counters that change often (play time, the
/// event file offset), never for unlocks.
pub fn save_quiet(base: &Path, progress: &Progress) -> Result<()> {
    write_main(base, &progress.game, progress)
}

pub fn list_backups(base: &Path, game: &str) -> Vec<BackupInfo> {
    let Ok(entries) = fs::read_dir(backups_dir(base, game)) else {
        return Vec::new();
    };
    let mut list: Vec<BackupInfo> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            let id = name.strip_suffix(".json")?.to_owned();
            let created = id.split('-').next()?.parse().ok()?;
            let unlocked = read_envelope(&e.path()).ok()?.unlocked.len();
            Some(BackupInfo {
                id,
                created,
                unlocked,
            })
        })
        .collect();
    list.sort_by(|a, b| b.created.cmp(&a.created).then(b.id.cmp(&a.id)));
    list
}

pub fn restore_backup(base: &Path, game: &str, id: &str) -> Result<Progress> {
    ensure!(
        !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit() || b == b'-'),
        "Unknown backup"
    );
    let progress = read_envelope(&backups_dir(base, game).join(format!("{id}.json")))
        .context("This backup is missing or damaged; nothing was changed.")?;
    save(base, &progress)?;
    crate::dlss::log(
        base,
        &format!("Trophies: {game} progress restored from backup {id}"),
    );
    Ok(progress)
}

/// Unlocks `id` (and the platinum when it completes the list). Returns the
/// trophies that were newly unlocked, in order. Unknown ids are refused.
pub fn unlock(
    progress: &mut Progress,
    list: &TrophyList,
    id: &str,
    source: Source,
    at: u64,
) -> Result<Vec<String>> {
    let Some(trophy) = list.get(id) else {
        bail!("Unknown trophy {id:?}");
    };
    if progress.unlocked.contains_key(id) {
        return Ok(Vec::new());
    }
    let playtime = Some(progress.playtime);
    progress.unlocked.insert(
        trophy.id.clone(),
        Unlock {
            at,
            source,
            playtime,
        },
    );
    let mut new = vec![trophy.id.clone()];
    if let Some(platinum) = list.platinum()
        && !progress.unlocked.contains_key(&platinum.id)
        && list
            .trophies
            .iter()
            .filter(|t| t.grade != Grade::Platinum)
            .all(|t| progress.unlocked.contains_key(&t.id))
    {
        // The platinum is only as genuine as the trophies under it.
        let forced = list
            .trophies
            .iter()
            .filter_map(|t| progress.unlocked.get(&t.id))
            .any(|u| u.source == Source::Debug);
        let platinum_source = if forced { Source::Debug } else { Source::Game };
        progress.unlocked.insert(
            platinum.id.clone(),
            Unlock {
                at,
                source: platinum_source,
                playtime,
            },
        );
        new.push(platinum.id.clone());
    }
    Ok(new)
}

/// Removes unlocks: every one when `ids` is empty.
pub fn reset(progress: &mut Progress, ids: &[String]) -> usize {
    let before = progress.unlocked.len();
    if ids.is_empty() {
        progress.unlocked.clear();
        progress.hints.clear();
        // Forget the game's ids too (the player's links stay).
        let links = std::mem::take(&mut progress.xbox.links);
        progress.xbox = XboxAchievements { links, ..Default::default() };
    } else {
        for id in ids {
            progress.unlocked.remove(id);
        }
    }
    before - progress.unlocked.len()
}

/// The progress as a portable, checksummed JSON text.
pub fn export(progress: &Progress) -> String {
    envelope_text(progress)
}

/// Reads an exported file: checksum, game and every trophy id are checked.
pub fn parse_import(text: &str, list: &TrophyList) -> Result<Progress> {
    let envelope: Envelope =
        serde_json::from_str(text).context("This is not a Krypt trophy file")?;
    ensure!(
        checksum(&envelope.progress) == envelope.sha256,
        "This trophy file was modified or damaged; nothing was imported."
    );
    ensure!(
        envelope.progress.game == list.game,
        "This trophy file is for another game"
    );
    for id in envelope.progress.unlocked.keys() {
        ensure!(
            list.get(id).is_some(),
            "This trophy file names an unknown trophy ({id})"
        );
    }
    Ok(envelope.progress)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::trophies::db;

    fn list() -> TrophyList {
        db::parse(db::BUILT_IN).unwrap()
    }

    #[test]
    fn save_load_and_recover_from_damage() {
        let base = tempfile::tempdir().unwrap();
        let list = list();
        let mut p = fresh("gta6");
        unlock(&mut p, &list, "trust", Source::Game, 10).unwrap();
        save(base.path(), &p).unwrap();
        unlock(&mut p, &list, "gunslinger", Source::Game, 20).unwrap();
        save(base.path(), &p).unwrap();
        assert_eq!(load(base.path(), "gta6").progress, p);
        assert_eq!(list_backups(base.path(), "gta6").len(), 1);

        // Damage the main file: the backup (one unlock) comes back.
        let main = main_file(base.path(), "gta6");
        let text = fs::read_to_string(&main)
            .unwrap()
            .replace("gunslinger", "gunslingex");
        fs::write(&main, text).unwrap();
        let loaded = load(base.path(), "gta6");
        assert!(loaded.recovered_from.is_some());
        assert_eq!(loaded.progress.unlocked.len(), 1);
        assert!(
            fs::read_dir(game_dir(base.path(), "gta6"))
                .unwrap()
                .flatten()
                .any(|e| e
                    .file_name()
                    .to_string_lossy()
                    .starts_with("progress.damaged-"))
        );
    }

    #[test]
    fn platinum_follows_the_rest_and_keeps_debug_honest() {
        let list = list();
        let mut p = fresh("gta6");
        let others: Vec<String> = list
            .trophies
            .iter()
            .filter(|t| t.grade != Grade::Platinum)
            .map(|t| t.id.clone())
            .collect();
        for id in &others[..others.len() - 1] {
            assert_eq!(unlock(&mut p, &list, id, Source::Game, 1).unwrap().len(), 1);
        }
        let last = unlock(&mut p, &list, others.last().unwrap(), Source::Debug, 2).unwrap();
        assert_eq!(last.len(), 2, "the platinum came with the last one");
        assert_eq!(p.unlocked["vice-got-a-price"].source, Source::Debug);
        assert!(unlock(&mut p, &list, "nope", Source::Game, 3).is_err());
        assert!(
            unlock(&mut p, &list, "trust", Source::Game, 3)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn export_import_checks_everything() {
        let list = list();
        let mut p = fresh("gta6");
        unlock(&mut p, &list, "trust", Source::Game, 1).unwrap();
        let text = export(&p);
        assert_eq!(parse_import(&text, &list).unwrap(), p);
        assert!(parse_import(&text.replace("\"at\": 1", "\"at\": 2"), &list).is_err());
        let mut other = p.clone();
        other
            .unlocked
            .insert("unknown-trophy".into(), p.unlocked["trust"].clone());
        assert!(parse_import(&export(&other), &list).is_err());
    }

    #[test]
    fn reset_some_or_all_and_restore() {
        let base = tempfile::tempdir().unwrap();
        let list = list();
        let mut p = fresh("gta6");
        for id in ["trust", "gunslinger", "top-fun"] {
            unlock(&mut p, &list, id, Source::Game, 1).unwrap();
        }
        save(base.path(), &p).unwrap();
        assert_eq!(reset(&mut p, &["trust".into()]), 1);
        save(base.path(), &p).unwrap();
        assert_eq!(reset(&mut p, &[]), 2);
        save(base.path(), &p).unwrap();
        let newest_full = list_backups(base.path(), "gta6")
            .into_iter()
            .find(|b| b.unlocked == 3)
            .unwrap();
        let back = restore_backup(base.path(), "gta6", &newest_full.id).unwrap();
        assert_eq!(back.unlocked.len(), 3);
        assert!(restore_backup(base.path(), "gta6", "../x").is_err());
    }
}
