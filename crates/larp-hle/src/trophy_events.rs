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

// ---- Memory trigger rules --------------------------------------------------
//
// `LARP_TROPHY_WATCH` (set by the launcher only for the game build the rules
// were made for) lists `trophy|offset|type|op|value` entries separated by
// `;`. Each reads a value at `offset` (hex) inside the title's own image,
// in this process: no other program opens the game, nothing is written. A
// background thread checks four times a second, and an entry that fires
// reports its trophy once and stops.

#[derive(Clone, Copy, Debug, PartialEq)]
enum Kind {
    U8,
    U16,
    U32,
    I32,
    U64,
    F32,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Op {
    Eq,
    Ge,
    Gt,
}

#[derive(Clone, Debug, PartialEq)]
struct Watch {
    trophy: String,
    offset: usize,
    kind: Kind,
    op: Op,
    value: f64,
}

fn parse_watch(entry: &str) -> Option<Watch> {
    let mut parts = entry.split('|');
    let trophy = parts.next()?.trim();
    let offset = usize::from_str_radix(parts.next()?.trim().trim_start_matches("0x"), 16).ok()?;
    let kind = match parts.next()?.trim() {
        "u8" => Kind::U8,
        "u16" => Kind::U16,
        "u32" => Kind::U32,
        "i32" => Kind::I32,
        "u64" => Kind::U64,
        "f32" => Kind::F32,
        _ => return None,
    };
    let op = match parts.next()?.trim() {
        "eq" => Op::Eq,
        "ge" => Op::Ge,
        "gt" => Op::Gt,
        _ => return None,
    };
    let value: f64 = parts.next()?.trim().parse().ok()?;
    let valid_id = !trophy.is_empty()
        && trophy
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
    valid_id.then(|| Watch {
        trophy: trophy.to_owned(),
        offset,
        kind,
        op,
        value,
    })
}

fn size(kind: Kind) -> usize {
    match kind {
        Kind::U8 => 1,
        Kind::U16 => 2,
        Kind::U32 | Kind::I32 | Kind::F32 => 4,
        Kind::U64 => 8,
    }
}

/// Reads a value inside the main image (bounds checked against its size).
fn read(base: usize, image: usize, watch: &Watch) -> Option<f64> {
    if watch.offset.checked_add(size(watch.kind))? > image {
        return None;
    }
    let at = base + watch.offset;
    // SAFETY: inside the mapped main image, which stays mapped for the run;
    // unaligned reads of plain integers.
    unsafe {
        Some(match watch.kind {
            Kind::U8 => (at as *const u8).read_volatile() as f64,
            Kind::U16 => (at as *const u16).read_unaligned() as f64,
            Kind::U32 => (at as *const u32).read_unaligned() as f64,
            Kind::I32 => (at as *const i32).read_unaligned() as f64,
            Kind::U64 => (at as *const u64).read_unaligned() as f64,
            Kind::F32 => (at as *const f32).read_unaligned() as f64,
        })
    }
}

fn fires(op: Op, now: f64, target: f64) -> bool {
    match op {
        Op::Eq => now == target,
        Op::Ge => now >= target,
        Op::Gt => now > target,
    }
}

/// Starts the watch thread when the launcher asked for one.
pub fn start_watches() {
    let Ok(spec) = std::env::var("LARP_TROPHY_WATCH") else {
        return;
    };
    let mut watches: Vec<Watch> = spec
        .split(';')
        .filter(|e| !e.trim().is_empty())
        .filter_map(parse_watch)
        .collect();
    if watches.is_empty() {
        return;
    }
    let Some(base) = crate::runtime::main_image() else {
        return;
    };
    let image = crate::runtime::image_size(base);
    tracing::info!(
        rules = watches.len(),
        "trophies: watching values for trigger rules"
    );
    let _ = std::thread::Builder::new()
        .name("trophy-watch".into())
        .spawn(move || {
            while !watches.is_empty() {
                std::thread::sleep(std::time::Duration::from_millis(250));
                watches.retain(|watch| match read(base, image, watch) {
                    Some(now) if fires(watch.op, now, watch.value) => {
                        event(
                            "rule-fired",
                            &format!("{} at {:#x} = {now}", watch.trophy, watch.offset),
                        );
                        unlock(&watch.trophy, "rule");
                        false
                    }
                    Some(_) => true,
                    None => {
                        event(
                            "rule-invalid",
                            &format!(
                                "{} at {:#x}: outside the game image",
                                watch.trophy, watch.offset
                            ),
                        );
                        false
                    }
                });
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_watch_entries() {
        let w = parse_watch("gunslinger|1a2b|u32|ge|5").unwrap();
        assert_eq!(
            (w.offset, w.kind, w.op, w.value),
            (0x1a2b, Kind::U32, Op::Ge, 5.0)
        );
        assert!(parse_watch("Bad Id|10|u32|ge|5").is_none());
        assert!(parse_watch("x|zz|u32|ge|5").is_none());
        assert!(parse_watch("x|10|u128|ge|5").is_none());
        assert!(fires(Op::Gt, 6.0, 5.0) && !fires(Op::Eq, 6.0, 5.0));
    }

    #[test]
    fn reads_stay_inside_the_image() {
        let data: [u8; 8] = [7, 0, 0, 0, 0, 0, 0x80, 0x3f];
        let base = data.as_ptr() as usize;
        let w = |offset, kind| Watch {
            trophy: "t".into(),
            offset,
            kind,
            op: Op::Ge,
            value: 0.0,
        };
        assert_eq!(read(base, 8, &w(0, Kind::U32)), Some(7.0));
        assert_eq!(read(base, 8, &w(4, Kind::F32)), Some(1.0));
        assert_eq!(read(base, 8, &w(6, Kind::U32)), None);
    }

    #[test]
    fn escapes_json() {
        assert_eq!(json("a\"b\\c\n"), "\"a\\\"b\\\\c\\u000a\"");
    }
}
