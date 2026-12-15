//! Live trophy tracking.
//!
//! The runtime (`krypt.exe`) appends one JSON line per event to
//! `<runtime>/events/achievements.jsonl` (path given in `LARP_TROPHY_EVENTS`).
//! A launcher thread checks the file's size once a second (a metadata read:
//! nothing touches the game), reads only the new bytes, unlocks what they
//! report and tells the page. The read position is saved with the progress,
//! so lines written while the launcher was closed are picked up later and
//! no line is counted twice.
//!
//! Line format, version 1:
//! `{"v":1,"kind":"unlock","id":"<trophy id or the game's achievement id>","source":"...","at":<unix s>}`
//! `{"v":1,"kind":"event","name":"<event>","detail":"<text>","at":<unix s>}`

use std::{
    collections::VecDeque,
    fs,
    io::{Read, Seek, SeekFrom},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};

use super::{GAME, db::TrophyList, store, store::Source};

pub const EVENTS_FILE: &str = "events/achievements.jsonl";
/// Raw events kept in memory for the Trophy Debug viewer.
const KEEP_EVENTS: usize = 300;
/// A single read never takes more than this (a runaway file cannot stall the launcher).
const MAX_READ: u64 = 1024 * 1024;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Event {
    #[serde(default)]
    pub v: u32,
    pub kind: String,
    #[serde(default)]
    pub id: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub detail: Option<String>,
    #[serde(default)]
    pub source: Option<String>,
    #[serde(default)]
    pub at: u64,
    /// Filled by the launcher: what it did with the line.
    #[serde(default)]
    pub outcome: Option<String>,
}

/// What the Trophy Debug page shows about the tracker.
#[derive(Clone, Debug, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackerState {
    pub events_file: Option<PathBuf>,
    pub file_size: u64,
    pub read_offset: u64,
    pub lines_read: u64,
    pub bad_lines: u64,
    pub last_read: Option<u64>,
    pub playing: bool,
    pub last_error: Option<String>,
}

#[derive(Default)]
pub struct Shared {
    pub root: Option<PathBuf>,
    pub events: VecDeque<Event>,
    pub state: TrackerState,
}

pub type Handle = Arc<Mutex<Shared>>;

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Finds the trophy a line names: by Krypt's id, else by the game's own id.
pub fn match_trophy<'a>(list: &'a TrophyList, id: &str) -> Option<&'a super::db::Trophy> {
    list.get(id).or_else(|| {
        list.trophies
            .iter()
            .find(|t| t.xbox_id.as_deref() == Some(id))
    })
}

/// Parses new lines. Returns the complete lines' events, the number of bytes
/// consumed (a trailing partial line is left for the next read) and how many
/// lines were not valid.
pub fn parse_chunk(bytes: &[u8]) -> (Vec<Event>, usize, u64) {
    let mut events = Vec::new();
    let mut bad = 0;
    let Some(last_newline) = bytes.iter().rposition(|&b| b == b'\n') else {
        return (events, 0, 0);
    };
    for line in bytes[..last_newline].split(|&b| b == b'\n') {
        let line = line.strip_suffix(b"\r").unwrap_or(line);
        if line.iter().all(u8::is_ascii_whitespace) {
            continue;
        }
        match serde_json::from_slice::<Event>(line) {
            Ok(event) if event.kind == "unlock" || event.kind == "event" => events.push(event),
            _ => bad += 1,
        }
    }
    (events, last_newline + 1, bad)
}

/// Applies events to the progress. Returns the trophy ids newly unlocked.
pub fn apply(
    progress: &mut store::Progress,
    list: &TrophyList,
    events: &mut [Event],
) -> Vec<String> {
    let mut new = Vec::new();
    for event in events.iter_mut() {
        if event.kind == "event" && event.name.as_deref() == Some("session-start") {
            // The game started: its first achievement reports are a sync.
            progress.xbox.syncing = true;
            progress.xbox.fresh = true;
            progress.xbox.last_report = 0;
            continue;
        }
        if event.kind != "unlock" {
            continue;
        }
        let Some(id) = event.id.as_deref() else {
            event.outcome = Some("no id".into());
            continue;
        };
        if matches!(event.source.as_deref(), Some("xbox-event" | "xbox")) {
            let id = id.to_owned();
            let (outcome, unlocked) = apply_xbox(progress, list, &id, event.at);
            event.outcome = Some(outcome);
            new.extend(unlocked);
            continue;
        }
        match match_trophy(list, id) {
            Some(trophy) => {
                let at = if event.at > 0 { event.at } else { now_secs() };
                let source = if event.source.as_deref() == Some("rule") {
                    Source::Rule
                } else {
                    Source::Game
                };
                let unlocked = store::unlock(progress, list, &trophy.id.clone(), source, at)
                    .unwrap_or_default();
                event.outcome = Some(if unlocked.is_empty() {
                    "already unlocked".into()
                } else {
                    format!("unlocked {}", trophy.id)
                });
                new.extend(unlocked);
            }
            None => event.outcome = Some("unknown trophy id".into()),
        }
    }
    new
}

/// The trophy a game achievement id stands for: the built-in list's
/// `xboxId`, else the player's link.
fn xbox_trophy<'a>(progress: &store::Progress, list: &'a TrophyList, id: &str) -> Option<&'a super::db::Trophy> {
    list.trophies
        .iter()
        .find(|t| t.xbox_id.as_deref() == Some(id))
        .or_else(|| progress.xbox.links.get(id).and_then(|t| list.get(t)))
}

/// One `AchievementUpdate` the game reported at 100 %. Returns what was
/// done, and the trophies to announce: only for an id reported outside a
/// sync that the loaded save had not earned (see
/// [`store::XboxAchievements`]). A sync starts with the first report after
/// the game starts, after a gap with an id already earned (the game sends
/// its list again), or with the very first report; it ends at a gap of more
/// than [`store::SYNC_GAP`] seconds.
fn apply_xbox(progress: &mut store::Progress, list: &TrophyList, id: &str, at: u64) -> (String, Vec<String>) {
    let at = if at > 0 { at } else { now_secs() };
    let xbox = &mut progress.xbox;
    let gap = xbox.last_report == 0 || at.saturating_sub(xbox.last_report) > store::SYNC_GAP;
    if xbox.syncing && !xbox.fresh && gap {
        xbox.syncing = false;
    }
    if !xbox.syncing && gap && (xbox.current.contains(id) || xbox.current.is_empty()) {
        xbox.syncing = true;
        xbox.fresh = true;
    }
    if xbox.syncing && xbox.fresh {
        xbox.current.clear();
        xbox.fresh = false;
    }
    xbox.last_report = at;
    let syncing = xbox.syncing;
    let earned = !xbox.current.insert(id.to_owned());
    xbox.seen
        .entry(id.to_owned())
        .or_insert(store::XboxSeen { first: at, baseline: syncing });
    let announce = !syncing && !earned;
    let what = match (syncing, earned) {
        (true, _) => "loaded with the save",
        (false, true) => "already seen",
        (false, false) => "new",
    };
    let Some(trophy) = xbox_trophy(progress, list, id) else {
        return (format!("Xbox achievement {id}: {what}, not linked to a trophy"), Vec::new());
    };
    let trophy = trophy.id.clone();
    let unlocked = store::unlock(progress, list, &trophy, Source::Game, at).unwrap_or_default();
    let outcome = match (unlocked.is_empty(), announce) {
        (true, _) => format!("Xbox achievement {id}: {what}, {trophy} already unlocked"),
        (false, true) => format!("Xbox achievement {id}: new, unlocked {trophy}"),
        (false, false) => format!("Xbox achievement {id}: {what}, recorded {trophy} without notification"),
    };
    (outcome, if announce { unlocked } else { Vec::new() })
}

/// Reads what was added since `offset`. Returns the events and the new offset.
fn read_new(path: &Path, offset: u64, shared: &Handle) -> std::io::Result<(Vec<Event>, u64)> {
    let size = fs::metadata(path)?.len();
    let mut offset = offset;
    if size < offset {
        // The file was replaced or emptied: start again from the beginning.
        offset = 0;
    }
    {
        let mut s = shared.lock().unwrap_or_else(|e| e.into_inner());
        s.state.file_size = size;
    }
    if size == offset {
        return Ok((Vec::new(), offset));
    }
    let mut file = fs::File::open(path)?;
    file.seek(SeekFrom::Start(offset))?;
    let mut bytes = Vec::new();
    file.take(MAX_READ).read_to_end(&mut bytes)?;
    let (events, used, bad) = parse_chunk(&bytes);
    let mut s = shared.lock().unwrap_or_else(|e| e.into_inner());
    s.state.lines_read += events.len() as u64;
    s.state.bad_lines += bad;
    Ok((events, offset + used as u64))
}

/// What the tracker reports to the page when trophies unlock.
pub type Notify = Box<dyn Fn(&[String], &TrophyList) + Send>;

/// Starts the tracker thread. `playing` says whether the game is running.
pub fn start(
    base: PathBuf,
    shared: Handle,
    playing: impl Fn() -> bool + Send + 'static,
    notify: Notify,
) {
    std::thread::Builder::new()
        .name("trophy-tracker".into())
        .spawn(move || {
            let mut last_tick = Instant::now();
            let mut unsaved_play = 0u64;
            let mut last_play_save = Instant::now();
            loop {
                std::thread::sleep(Duration::from_secs(1));
                let elapsed = last_tick.elapsed().as_secs();
                let is_playing = playing();
                if elapsed >= 1 {
                    last_tick = Instant::now();
                    if is_playing {
                        unsaved_play += elapsed.min(5);
                    }
                }
                let root = {
                    let mut s = shared.lock().unwrap_or_else(|e| e.into_inner());
                    s.state.playing = is_playing;
                    s.root.clone()
                };
                let flush_play = unsaved_play > 0
                    && (last_play_save.elapsed() >= Duration::from_secs(60) || !is_playing);
                let Some(root) = root else { continue };
                let path = root.join(EVENTS_FILE);
                {
                    let mut s = shared.lock().unwrap_or_else(|e| e.into_inner());
                    s.state.events_file = Some(path.clone());
                }
                let exists = path.is_file();
                // The active player profile's progress (read each tick: cheap).
                let profile_base = crate::profiles::root(&base);
                let result = super::change(&profile_base, |progress, list| {
                    if flush_play {
                        progress.playtime += unsaved_play;
                    }
                    let (mut events, offset) = if exists {
                        read_new(&path, progress.events_offset, &shared)?
                    } else {
                        (Vec::new(), progress.events_offset)
                    };
                    let mut new = apply(progress, list, &mut events);
                    progress.events_offset = offset;
                    // Trigger rules (event, file, memory results).
                    let mut rules = super::rules::load(&profile_base, GAME);
                    if !rules.is_empty() {
                        let (fired, log) =
                            super::rules::evaluate(&mut rules, progress, list, &events);
                        if !log.is_empty() {
                            super::rules::save(&profile_base, GAME, &rules)?;
                            events.extend(log);
                        }
                        new.extend(fired);
                    }
                    Ok((new, events, offset))
                });
                if flush_play {
                    unsaved_play = 0;
                    last_play_save = Instant::now();
                }
                let mut s = shared.lock().unwrap_or_else(|e| e.into_inner());
                match result {
                    Ok((new, events, offset)) => {
                        s.state.last_error = None;
                        s.state.read_offset = offset;
                        if !events.is_empty() {
                            s.state.last_read = Some(now_secs());
                        }
                        for event in events {
                            if s.events.len() == KEEP_EVENTS {
                                s.events.pop_front();
                            }
                            s.events.push_back(event);
                        }
                        drop(s);
                        if !new.is_empty() {
                            crate::dlss::log(
                                &profile_base,
                                &format!("Trophies: unlocked {}", new.join(", ")),
                            );
                            let list = super::db::load(&profile_base, GAME);
                            notify(&new, &list);
                        }
                    }
                    Err(error) => s.state.last_error = Some(format!("{error:#}")),
                }
            }
        })
        .expect("start the trophy tracker");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::trophies::db;

    #[test]
    fn partial_and_bad_lines() {
        let text = b"{\"v\":1,\"kind\":\"unlock\",\"id\":\"trust\",\"at\":5}\nnot json\n{\"v\":1,\"kind\":\"event\",\"name\":\"x\"}\n{\"v\":1,\"ki";
        let (events, used, bad) = parse_chunk(text);
        assert_eq!(events.len(), 2);
        assert_eq!(bad, 1);
        assert_eq!(&text[used..], b"{\"v\":1,\"ki");
        assert_eq!(parse_chunk(b"no newline yet").1, 0);
    }

    #[test]
    fn applies_by_krypt_id_or_game_id() {
        let mut list = db::parse(db::BUILT_IN).unwrap();
        list.trophies
            .iter_mut()
            .find(|t| t.id == "gunslinger")
            .unwrap()
            .xbox_id = Some("36".into());
        let mut progress = store::fresh("gta6");
        let mut events = vec![
            Event {
                v: 1,
                kind: "unlock".into(),
                id: Some("trust".into()),
                name: None,
                detail: None,
                source: None,
                at: 9,
                outcome: None,
            },
            Event {
                v: 1,
                kind: "unlock".into(),
                id: Some("36".into()),
                name: None,
                detail: None,
                source: None,
                at: 10,
                outcome: None,
            },
            Event {
                v: 1,
                kind: "unlock".into(),
                id: Some("999".into()),
                name: None,
                detail: None,
                source: None,
                at: 11,
                outcome: None,
            },
            Event {
                v: 1,
                kind: "unlock".into(),
                id: Some("trust".into()),
                name: None,
                detail: None,
                source: None,
                at: 12,
                outcome: None,
            },
        ];
        let new = apply(&mut progress, &list, &mut events);
        assert_eq!(new, vec!["trust".to_string(), "gunslinger".to_string()]);
        assert_eq!(progress.unlocked["trust"].at, 9);
        assert_eq!(events[2].outcome.as_deref(), Some("unknown trophy id"));
        assert_eq!(events[3].outcome.as_deref(), Some("already unlocked"));
    }

    fn xbox(id: &str, at: u64) -> Event {
        Event {
            v: 1,
            kind: "unlock".into(),
            id: Some(id.into()),
            name: None,
            detail: None,
            source: Some("xbox-event".into()),
            at,
            outcome: None,
        }
    }

    fn session_start() -> Event {
        Event { kind: "event".into(), name: Some("session-start".into()), id: None, source: None, ..xbox("", 0) }
    }

    #[test]
    fn xbox_reports_announce_only_ids_new_to_the_loaded_save() {
        let mut list = db::parse(db::BUILT_IN).unwrap();
        for (trophy, id) in [("trust", "1"), ("gunslinger", "2"), ("in-the-beginning", "9")] {
            list.trophies.iter_mut().find(|t| t.id == trophy).unwrap().xbox_id = Some(id.into());
        }
        let mut progress = store::fresh("gta6");

        // The game starts and syncs a save far into the story: no notification.
        let mut load = vec![session_start(), xbox("1", 1000), xbox("2", 1001), xbox("3", 1002), xbox("9", 1003)];
        assert!(apply(&mut progress, &list, &mut load).is_empty());
        assert!(progress.unlocked.contains_key("in-the-beginning"));
        assert!(progress.xbox.seen["3"].baseline);
        assert!(load[3].outcome.as_deref().unwrap().contains("loaded with the save"));

        // Next run, an early save: its sync replaces the list, nothing pops.
        let mut early = vec![session_start(), xbox("1", 5000)];
        assert!(apply(&mut progress, &list, &mut early).is_empty());
        assert_eq!(progress.xbox.current.iter().collect::<Vec<_>>(), ["1"]);

        // While playing: id 9 is new to this save, so it is announced, even
        // though the other save had it (the trophy was recorded then).
        progress.unlocked.remove("in-the-beginning");
        let mut live = vec![xbox("9", 5100)];
        assert_eq!(apply(&mut progress, &list, &mut live), vec!["in-the-beginning".to_string()]);

        // The game sends the list again later in the run: a sync, no notification.
        let mut again = vec![xbox("1", 6000), xbox("9", 6001), xbox("2", 6002)];
        assert!(apply(&mut progress, &list, &mut again).is_empty());
        assert!(progress.xbox.current.contains("2"));

        // Game or launcher restarted on the same save: nothing new.
        let mut restart = vec![session_start(), xbox("1", 9000), xbox("9", 9001), xbox("2", 9002)];
        assert!(apply(&mut progress, &list, &mut restart).is_empty());

        // A linked id reported in a sync records its trophy without a notification.
        progress.xbox.links.insert("3".into(), "paradise-lost".into());
        let mut linked = vec![session_start(), xbox("3", 9500)];
        assert!(apply(&mut progress, &list, &mut linked).is_empty());
        assert!(progress.unlocked.contains_key("paradise-lost"));

        // Resetting every trophy forgets the game's ids, keeps the links.
        store::reset(&mut progress, &[]);
        assert!(progress.xbox.seen.is_empty() && progress.xbox.current.is_empty());
        assert_eq!(progress.xbox.links["3"], "paradise-lost");
    }

    #[test]
    fn reads_only_new_bytes_and_survives_truncation() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.jsonl");
        let shared: Handle = Default::default();
        fs::write(&path, "{\"v\":1,\"kind\":\"event\",\"name\":\"a\"}\n").unwrap();
        let (events, offset) = read_new(&path, 0, &shared).unwrap();
        assert_eq!(events.len(), 1);
        let (events, same) = read_new(&path, offset, &shared).unwrap();
        assert!(events.is_empty());
        assert_eq!(same, offset);
        fs::write(&path, "").unwrap();
        let (_, reset) = read_new(&path, offset, &shared).unwrap();
        assert_eq!(reset, 0);
    }
}
