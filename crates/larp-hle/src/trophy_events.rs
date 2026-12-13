//! Trophy events for the Krypt launcher.
//!
//! The launcher passes a file path in `LARP_TROPHY_EVENTS`; each event is
//! appended as one JSON line (format in the launcher's
//! `trophies/tracker.rs`). Writing is a short append under a lock, only when
//! something happens: nothing here runs per frame. Without the variable
//! nothing is written.

use std::collections::HashSet;
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::sync::{Mutex, OnceLock};

static FILE: OnceLock<Option<Mutex<File>>> = OnceLock::new();
static SEEN: Mutex<Option<HashSet<String>>> = Mutex::new(None);

fn file() -> Option<&'static Mutex<File>> {
    FILE.get_or_init(|| {
        let path = std::env::var_os("LARP_TROPHY_EVENTS")?;
        let path = std::path::PathBuf::from(path);
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        match OpenOptions::new().create(true).append(true).open(&path) {
            Ok(file) => Some(Mutex::new(file)),
            Err(error) => {
                tracing::warn!(path = %path.display(), %error, "trophies: the event file could not be opened");
                None
            }
        }
    })
    .as_ref()
}

/// JSON string escaping for the few characters that need it.
fn json(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn write(line: String) {
    let Some(file) = file() else { return };
    let mut file = file.lock().unwrap_or_else(|e| e.into_inner());
    // One write call per line, so a reader never sees half a line for long.
    let _ = file.write_all(format!("{line}\n").as_bytes());
    let _ = file.flush();
}

/// The game reported that an achievement unlocked.
pub fn unlock(id: &str, source: &str) {
    tracing::info!(id, source, "trophies: achievement unlocked");
    write(format!(
        "{{\"v\":1,\"kind\":\"unlock\",\"id\":{},\"source\":{},\"at\":{}}}",
        json(id),
        json(source),
        now()
    ));
}

/// Something the trophy tracker may care about (shown in Trophy Debug mode,
/// usable in trigger rules).
pub fn event(name: &str, detail: &str) {
    write(format!(
        "{{\"v\":1,\"kind\":\"event\",\"name\":{},\"detail\":{},\"at\":{}}}",
        json(name),
        json(detail),
        now()
    ));
}

/// Like [`event`], once per `name` and `detail` for the run.
pub fn event_once(name: &str, detail: &str) {
    let key = format!("{name}\u{1}{detail}");
    let mut seen = SEEN.lock().unwrap_or_else(|e| e.into_inner());
    if seen.get_or_insert_with(HashSet::new).insert(key) {
        drop(seen);
        event(name, detail);
    }
}
