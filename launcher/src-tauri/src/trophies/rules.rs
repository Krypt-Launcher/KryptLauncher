//! Trigger rules: link a trophy to something concrete.
//!
//! * `event`: an event the runtime reports (name, optionally text in its detail);
//! * `file`: a file that changes after the rule is made (its modification time);
//! * `memory`: a value inside the game's own image reaching a target. The
//!   runtime reads it in its own process (see `trophy_events.rs`); offsets
//!   belong to one build of the game, so such a rule only runs on that build.
//!
//! Rules live in `<launcher>/trophies/<game>/rules.json`. Memory rules are
//! also written to `<runtime>/events/watches.txt` for the launch command.

use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};

use super::{db::TrophyList, store, tracker::Event};

pub const WATCH_FILE: &str = "events/watches.txt";
const MAX_RULES: usize = 200;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Trigger {
    #[serde(rename_all = "camelCase")]
    Event {
        name: String,
        contains: Option<String>,
    },
    #[serde(rename_all = "camelCase")]
    File {
        path: PathBuf,
        baseline: Option<u64>,
    },
    #[serde(rename_all = "camelCase")]
    Memory {
        offset: String,
        value_type: String,
        op: String,
        value: f64,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub id: String,
    pub trophy: String,
    pub trigger: Trigger,
    /// The game build the rule was made on (memory rules only run there).
    pub game_build: String,
    pub created: u64,
    pub fired: Option<u64>,
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn rules_path(base: &Path, game: &str) -> PathBuf {
    store::game_dir(base, game).join("rules.json")
}

pub fn load(base: &Path, game: &str) -> Vec<Rule> {
    fs::read_to_string(rules_path(base, game))
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

pub fn save(base: &Path, game: &str, rules: &[Rule]) -> Result<()> {
    let path = rules_path(base, game);
    fs::create_dir_all(path.parent().unwrap()).context("Creating the trophies folder")?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, serde_json::to_vec_pretty(rules)?).context("Saving the rules")?;
    fs::rename(&temp, &path).context("Saving the rules")
}

fn mtime(path: &Path) -> Option<u64> {
    fs::metadata(path)
        .ok()?
        .modified()
        .ok()?
        .duration_since(UNIX_EPOCH)
        .ok()
        .map(|d| d.as_secs())
}

/// Checks a new rule and fills what the launcher measures (file baseline).
pub fn prepare(mut rule: Rule, list: &TrophyList, game_build: &str) -> Result<Rule> {
    ensure!(
        list.get(&rule.trophy).is_some(),
        "Choose a trophy for the rule"
    );
    match &mut rule.trigger {
        Trigger::Event { name, contains } => {
            *name = name.trim().to_owned();
            ensure!(!name.is_empty() && name.len() <= 100, "Give the event name");
            if contains.as_deref().is_some_and(|c| c.trim().is_empty()) {
                *contains = None;
            }
        }
        Trigger::File { path, baseline } => {
            ensure!(path.is_absolute(), "Choose the file to watch");
            *baseline = Some(mtime(path).unwrap_or(0));
        }
        Trigger::Memory {
            offset,
            value_type,
            op,
            value,
        } => {
            let hex = offset.trim().trim_start_matches("0x").to_ascii_lowercase();
            ensure!(
                !hex.is_empty() && hex.len() <= 12 && hex.bytes().all(|b| b.is_ascii_hexdigit()),
                "The offset must be a hexadecimal number"
            );
            *offset = hex;
            ensure!(
                ["u8", "u16", "u32", "i32", "u64", "f32"].contains(&value_type.as_str()),
                "Unknown value type"
            );
            ensure!(
                ["eq", "ge", "gt"].contains(&op.as_str()),
                "Unknown comparison"
            );
            ensure!(value.is_finite(), "The target value is not a number");
        }
    }
    rule.id = format!("r{}", now_secs()) + &format!("{:04x}", rand_suffix());
    rule.game_build = game_build.to_owned();
    rule.created = now_secs();
    rule.fired = None;
    Ok(rule)
}

fn rand_suffix() -> u16 {
    std::time::SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.subsec_nanos() as u16)
        .unwrap_or(0)
}

pub fn add(base: &Path, game: &str, rule: Rule) -> Result<Vec<Rule>> {
    let mut rules = load(base, game);
    ensure!(rules.len() < MAX_RULES, "Too many rules");
    rules.push(rule);
    save(base, game, &rules)?;
    Ok(rules)
}

pub fn remove(base: &Path, game: &str, id: &str) -> Result<Vec<Rule>> {
    let mut rules = load(base, game);
    let before = rules.len();
    rules.retain(|r| r.id != id);
    if rules.len() == before {
        bail!("Unknown rule");
    }
    save(base, game, &rules)?;
    Ok(rules)
}

/// The lines for `watches.txt`: `build|trophy|offset|type|op|value`.
pub fn watch_lines(rules: &[Rule]) -> String {
    rules
        .iter()
        .filter(|r| r.fired.is_none())
        .filter_map(|r| match &r.trigger {
            Trigger::Memory {
                offset,
                value_type,
                op,
                value,
            } => Some(format!(
                "{}|{}|{}|{}|{}|{}\n",
                r.game_build, r.trophy, offset, value_type, op, value
            )),
            _ => None,
        })
        .collect()
}

pub fn write_watch_file(root: &Path, rules: &[Rule]) -> Result<()> {
    let path = root.join(WATCH_FILE);
    fs::create_dir_all(path.parent().unwrap()).context("Creating the events folder")?;
    fs::write(&path, watch_lines(rules)).context("Writing the memory rules for the game")
}

/// For the launch command: the memory rules of this game build, as the
/// runtime reads them (`trophy|offset|type|op|value;...`).
pub fn watch_env(root: &Path, game_build: &str) -> Option<String> {
    let text = fs::read_to_string(root.join(WATCH_FILE)).ok()?;
    let entries: Vec<&str> = text
        .lines()
        .filter_map(|line| line.split_once('|'))
        .filter(|(build, _)| *build == game_build)
        .map(|(_, rest)| rest)
        .collect();
    (!entries.is_empty()).then(|| entries.join(";"))
}

/// Runs event and file rules. Returns the trophies newly unlocked and log
/// lines for the trigger logger. Marks fired rules (they fire once).
pub fn evaluate(
    rules: &mut [Rule],
    progress: &mut store::Progress,
    list: &TrophyList,
    events: &[Event],
) -> (Vec<String>, Vec<Event>) {
    let mut new = Vec::new();
    let mut log = Vec::new();
    let now = now_secs();
    for rule in rules.iter_mut().filter(|r| r.fired.is_none()) {
        let hit: Option<String> = match &rule.trigger {
            Trigger::Event { name, contains } => events
                .iter()
                .find(|e| {
                    e.kind == "event"
                        && e.name.as_deref() == Some(name.as_str())
                        && contains
                            .as_deref()
                            .is_none_or(|c| e.detail.as_deref().unwrap_or("").contains(c))
                })
                .map(|e| format!("event {} ({})", name, e.detail.as_deref().unwrap_or(""))),
            Trigger::File { path, baseline } => mtime(path)
                .filter(|m| *m > baseline.unwrap_or(0))
                .map(|_| format!("file changed: {}", path.display())),
            Trigger::Memory { .. } => events
                .iter()
                .find(|e| {
                    e.kind == "event"
                        && e.name.as_deref() == Some("rule-fired")
                        && e.detail
                            .as_deref()
                            .is_some_and(|d| d.starts_with(&format!("{} ", rule.trophy)))
                })
                .map(|e| format!("memory: {}", e.detail.as_deref().unwrap_or(""))),
        };
        if let Some(why) = hit {
            rule.fired = Some(now);
            let unlocked = store::unlock(progress, list, &rule.trophy, store::Source::Rule, now)
                .unwrap_or_default();
            log.push(Event {
                v: 1,
                kind: "rule".into(),
                id: Some(rule.trophy.clone()),
                name: Some(rule.id.clone()),
                detail: Some(why),
                source: Some("rule".into()),
                at: now,
                outcome: Some(if unlocked.is_empty() {
                    "already unlocked".into()
                } else {
                    format!("unlocked {}", rule.trophy)
                }),
            });
            new.extend(unlocked);
        }
    }
    (new, log)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::trophies::db;

    fn rule(trophy: &str, trigger: Trigger) -> Rule {
        Rule {
            id: String::new(),
            trophy: trophy.into(),
            trigger,
            game_build: String::new(),
            created: 0,
            fired: None,
        }
    }

    #[test]
    fn checks_rules() {
        let list = db::parse(db::BUILT_IN).unwrap();
        assert!(
            prepare(
                rule(
                    "nope",
                    Trigger::Event {
                        name: "x".into(),
                        contains: None
                    }
                ),
                &list,
                "b"
            )
            .is_err()
        );
        let mem = Trigger::Memory {
            offset: "0x1A2B".into(),
            value_type: "u32".into(),
            op: "ge".into(),
            value: 5.0,
        };
        let r = prepare(rule("gunslinger", mem), &list, "b1").unwrap();
        assert!(matches!(&r.trigger, Trigger::Memory { offset, .. } if offset == "1a2b"));
        let bad = Trigger::Memory {
            offset: "zz".into(),
            value_type: "u32".into(),
            op: "ge".into(),
            value: 5.0,
        };
        assert!(prepare(rule("gunslinger", bad), &list, "b").is_err());
        assert!(
            prepare(
                rule(
                    "trust",
                    Trigger::File {
                        path: "relative.txt".into(),
                        baseline: None
                    }
                ),
                &list,
                "b"
            )
            .is_err()
        );
    }

    #[test]
    fn event_and_file_rules_fire_once() {
        let list = db::parse(db::BUILT_IN).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("save.dat");
        fs::write(&file, b"a").unwrap();
        let mut rules = vec![
            prepare(
                rule(
                    "trust",
                    Trigger::Event {
                        name: "chapter".into(),
                        contains: Some("2".into()),
                    },
                ),
                &list,
                "b",
            )
            .unwrap(),
            prepare(
                rule(
                    "top-fun",
                    Trigger::File {
                        path: file.clone(),
                        baseline: None,
                    },
                ),
                &list,
                "b",
            )
            .unwrap(),
        ];
        // Make the file look older than its baseline was, then changed.
        if let Trigger::File { baseline, .. } = &mut rules[1].trigger {
            *baseline = Some(baseline.unwrap() - 10);
        }
        let mut progress = store::fresh("gta6");
        let ev = |name: &str, detail: &str| Event {
            v: 1,
            kind: "event".into(),
            id: None,
            name: Some(name.into()),
            detail: Some(detail.into()),
            source: None,
            at: 0,
            outcome: None,
        };
        let (new, log) = evaluate(&mut rules, &mut progress, &list, &[ev("chapter", "1")]);
        assert_eq!(new, vec!["top-fun".to_string()]);
        assert_eq!(log.len(), 1);
        let (new, _) = evaluate(&mut rules, &mut progress, &list, &[ev("chapter", "2")]);
        assert_eq!(new, vec!["trust".to_string()]);
        let (new, log) = evaluate(&mut rules, &mut progress, &list, &[ev("chapter", "2")]);
        assert!(new.is_empty() && log.is_empty());
        assert_eq!(progress.unlocked["trust"].source, store::Source::Rule);
    }

    #[test]
    fn memory_rules_reach_the_launch_only_for_their_build() {
        let list = db::parse(db::BUILT_IN).unwrap();
        let root = tempfile::tempdir().unwrap();
        let mem = |o: &str| Trigger::Memory {
            offset: o.into(),
            value_type: "u32".into(),
            op: "ge".into(),
            value: 5.0,
        };
        let rules = vec![
            prepare(rule("gunslinger", mem("10")), &list, "build-a").unwrap(),
            prepare(rule("trust", mem("20")), &list, "build-b").unwrap(),
        ];
        write_watch_file(root.path(), &rules).unwrap();
        assert_eq!(
            watch_env(root.path(), "build-a").as_deref(),
            Some("gunslinger|10|u32|ge|5")
        );
        assert_eq!(watch_env(root.path(), "build-c"), None);
    }
}
