//! Console-style trophies for the game Krypt runs.
//!
//! * `db`: the trophy list (built in, updatable).
//! * `store`: the player's progress, checksummed, with backups.
//!
//! Every change goes through [`change`], which holds one lock, so the
//! tracker, the page and Trophy Debug mode never write over each other.

pub mod db;
pub mod notify;
pub mod rules;
pub mod store;
pub mod tracker;

use std::{path::Path, sync::Mutex};

use anyhow::Result;
use serde::Serialize;

use store::{BackupInfo, Progress, Settings, Source};

/// The only game Krypt runs today.
pub const GAME: &str = "gta6";

static LOCK: Mutex<()> = Mutex::new(());

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub list: db::TrophyList,
    pub progress: Progress,
    /// Set when damaged progress was replaced by a backup at load.
    pub recovered_from: Option<String>,
    pub backups: Vec<BackupInfo>,
}

/// Loads, changes and saves the progress under the lock.
pub fn change<T>(
    base: &Path,
    edit: impl FnOnce(&mut Progress, &db::TrophyList) -> Result<T>,
) -> Result<T> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let list = db::load(base, GAME);
    let mut progress = store::load(base, GAME).progress;
    let before = progress.clone();
    let result = edit(&mut progress, &list)?;
    if progress != before {
        // Only real changes earn a backup; play time and the read position
        // change every minute and would push the useful backups out.
        let meaningful = progress.unlocked != before.unlocked
            || progress.settings != before.settings
            || progress.hints != before.hints;
        if meaningful {
            store::save(base, &progress)?;
        } else {
            store::save_quiet(base, &progress)?;
        }
    }
    Ok(result)
}

pub fn view(base: &Path) -> View {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let loaded = store::load(base, GAME);
    View {
        list: db::load(base, GAME),
        progress: loaded.progress,
        recovered_from: loaded.recovered_from,
        backups: store::list_backups(base, GAME),
    }
}

pub fn set_settings(base: &Path, settings: Settings) -> Result<()> {
    change(base, |p, _| {
        p.settings = settings;
        Ok(())
    })
}

/// Trophy Debug mode: unlocks marked as forced, never counted in statistics.
pub fn debug_unlock(base: &Path, ids: &[String]) -> Result<Vec<String>> {
    let new = change(base, |p, list| {
        let mut new = Vec::new();
        for id in ids {
            new.extend(store::unlock(p, list, id, Source::Debug, now_secs())?);
        }
        Ok(new)
    })?;
    crate::dlss::log(base, &format!("Trophies: debug unlock {}", new.join(", ")));
    Ok(new)
}

/// Links a game achievement id to a Krypt trophy (or unlinks it with
/// `None`), in Trophy Debug mode, from what the player saw happen. An id
/// already seen records its trophy as unlocked then, without a
/// notification.
pub fn xbox_link(base: &Path, xbox_id: &str, trophy: Option<&str>) -> Result<()> {
    change(base, |p, list| {
        let Some(trophy) = trophy else {
            p.xbox.links.remove(xbox_id);
            return Ok(());
        };
        anyhow::ensure!(list.get(trophy).is_some(), "Unknown trophy {trophy:?}");
        p.xbox.links.insert(xbox_id.to_owned(), trophy.to_owned());
        // The loaded save has earned it: record the trophy (no notification).
        if p.xbox.current.contains(xbox_id) {
            let at = p.xbox.seen.get(xbox_id).map_or_else(crate::discord_rpc::now_secs, |seen| seen.first);
            store::unlock(p, list, trophy, Source::Game, at)?;
        }
        Ok(())
    })?;
    crate::dlss::log(base, &format!("Trophies: Xbox achievement {xbox_id} linked to {}", trophy.unwrap_or("nothing")));
    Ok(())
}

pub fn reset(base: &Path, ids: &[String]) -> Result<usize> {
    let removed = change(base, |p, _| Ok(store::reset(p, ids)))?;
    crate::dlss::log(base, &format!("Trophies: reset {removed} unlock(s)"));
    Ok(removed)
}

pub fn export(base: &Path, to: &Path) -> Result<()> {
    let text = {
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        store::export(&store::load(base, GAME).progress)
    };
    std::fs::write(to, text).map_err(|e| anyhow::anyhow!("Could not write {}: {e}", to.display()))
}

pub fn import(base: &Path, from: &Path) -> Result<usize> {
    let text = std::fs::read_to_string(from)
        .map_err(|e| anyhow::anyhow!("Could not read {}: {e}", from.display()))?;
    let count = change(base, |p, list| {
        let imported = store::parse_import(&text, list)?;
        *p = imported;
        Ok(p.unlocked.len())
    })?;
    crate::dlss::log(
        base,
        &format!(
            "Trophies: imported {count} unlock(s) from {}",
            from.display()
        ),
    );
    Ok(count)
}

pub fn restore(base: &Path, id: &str) -> Result<Progress> {
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    store::restore_backup(base, GAME, id)
}

pub fn install_list(base: &Path, from: &Path) -> Result<String> {
    let text = std::fs::read_to_string(from)
        .map_err(|e| anyhow::anyhow!("Could not read {}: {e}", from.display()))?;
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    db::install_list(base, GAME, &text)
}
