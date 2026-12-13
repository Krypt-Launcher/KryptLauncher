//! Play statistics: every game session Krypt starts, with its length.
//!
//! A small thread watches whether the game runs (once a second, no disk
//! access) and writes `stats/sessions.json` when a session starts, once a
//! minute while it lasts (so a crash loses at most a minute) and when it ends.
//! Writes are atomic (temporary file, then rename).

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

const FILE: &str = "stats/sessions.json";
/// Sessions kept in detail; older ones still count in the totals.
const KEEP: usize = 1000;
/// A session shorter than this (a crash on start) is not counted.
const MIN_SECONDS: u64 = 10;

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub start: u64,
    pub seconds: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct Stats {
    /// Sessions older than the kept list, folded into totals.
    pub archived_seconds: u64,
    pub archived_sessions: u64,
    pub sessions: Vec<Session>,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn load(base: &Path) -> Stats {
    fs::read_to_string(base.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save(base: &Path, stats: &Stats) -> Result<()> {
    let path = base.join(FILE);
    let dir = path.parent().expect("stats file has a folder");
    fs::create_dir_all(dir).with_context(|| format!("Could not create {}", dir.display()))?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec(stats)?)
        .with_context(|| format!("Could not write {}", temp.display()))?;
    fs::rename(&temp, &path).with_context(|| format!("Could not save {}", path.display()))
}

/// Sets the length of the session that began at `start`, adding it if new.
fn record(stats: &mut Stats, start: u64, seconds: u64) {
    match stats.sessions.iter_mut().find(|s| s.start == start) {
        Some(session) => session.seconds = seconds,
        None => stats.sessions.push(Session { start, seconds }),
    }
    while stats.sessions.len() > KEEP {
        let old = stats.sessions.remove(0);
        stats.archived_seconds += old.seconds;
        stats.archived_sessions += 1;
    }
}

/// Starts the session watcher.
pub fn start(base: PathBuf, playing: impl Fn() -> bool + Send + 'static) {
    std::thread::Builder::new()
        .name("play-stats".into())
        .spawn(move || {
            // (start time, seconds played, seconds at the last save)
            let mut current: Option<(u64, u64, u64)> = None;
            loop {
                std::thread::sleep(Duration::from_secs(1));
                let is_playing = playing();
                let write = match (&mut current, is_playing) {
                    (None, true) => {
                        current = Some((now(), 0, 0));
                        false
                    }
                    (Some((_, played, saved)), true) => {
                        *played += 1;
                        *played >= MIN_SECONDS && *played - *saved >= 60
                    }
                    (Some(_), false) => true,
                    (None, false) => false,
                };
                if !write {
                    continue;
                }
                let Some((start, played, _)) = current else {
                    continue;
                };
                if played >= MIN_SECONDS {
                    // The profile can't change while the game runs.
                    let dir = crate::profiles::root(&base);
                    let mut stats = load(&dir);
                    record(&mut stats, start, played);
                    if let Err(error) = save(&dir, &stats) {
                        crate::dlss::log(&base, &format!("Play statistics: {error:#}"));
                    }
                }
                current = if is_playing {
                    Some((start, played, played))
                } else {
                    None
                };
            }
        })
        .expect("start the play statistics");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn record_updates_and_archives() {
        let mut stats = Stats::default();
        record(&mut stats, 100, 60);
        record(&mut stats, 100, 120);
        assert_eq!(
            stats.sessions,
            vec![Session {
                start: 100,
                seconds: 120
            }]
        );
        for i in 0..KEEP as u64 {
            record(&mut stats, 1000 + i, 10);
        }
        assert_eq!(stats.sessions.len(), KEEP);
        assert_eq!(stats.archived_sessions, 1);
        assert_eq!(stats.archived_seconds, 120);
    }

    #[test]
    fn save_and_load() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(dir.path()), Stats::default());
        let mut stats = Stats::default();
        record(&mut stats, 5, 3600);
        save(dir.path(), &stats).unwrap();
        assert_eq!(load(dir.path()), stats);
    }
}
