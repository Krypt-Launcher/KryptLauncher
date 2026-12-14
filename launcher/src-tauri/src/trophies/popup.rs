//! The trophy popup shown over the game, top right of the primary screen,
//! while the launcher is not in front (`src/trophyPopup.ts`). Its window is
//! transparent, always on top, click-through and never takes focus, so the
//! game keeps its input. It works over windowed and borderless fullscreen
//! games, which is how Krypt runs. The page gets its trophies in the URL and
//! needs no IPC; this side closes the window once they have all been shown.

use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const LABEL: &str = "trophy-popup";
/// How long each trophy stays on screen.
const EACH: Duration = Duration::from_millis(6000);
/// The window's size in logical pixels: the 540 x 132 banner and its glow,
/// 28 pixels from the screen's top right corner.
const WIDTH: f64 = 600.0;
const HEIGHT: f64 = 196.0;

/// Which popup is showing, so an older one's timer does not close a newer one.
static SHOWING: AtomicU64 = AtomicU64::new(0);

#[derive(Serialize)]
struct Item<'a> {
    name: &'a str,
}

/// Shows `names`, one after another, replacing any popup still showing.
/// `base` is the launcher's data folder: the popup shares the launcher
/// window's WebView2 profile.
pub fn show(app: &AppHandle, base: &Path, names: &[&str], language: &str, system: Option<&str>) -> tauri::Result<()> {
    if names.is_empty() {
        return Ok(());
    }
    if let Some(old) = app.get_webview_window(LABEL) {
        // destroy, not close: closing asks the window event handler.
        let _ = old.destroy();
    }
    let monitor = app.primary_monitor()?.ok_or(tauri::Error::WindowNotFound)?;
    let scale = monitor.scale_factor();
    let (at, size) = (monitor.position(), monitor.size());
    let right = f64::from(at.x) / scale + f64::from(size.width) / scale;
    let top = f64::from(at.y) / scale;

    let items: Vec<Item> = names.iter().map(|name| Item { name }).collect();
    let mut query = format!(
        "trophy-popup.html?ms={}&lang={}&trophies={}",
        EACH.as_millis(),
        encode(language),
        encode(&serde_json::to_string(&items).unwrap_or_default()),
    );
    if let Some(system) = system {
        query.push_str(&format!("&system={}", encode(system)));
    }

    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(query.into()))
        .title("Krypt")
        .data_directory(base.join("webview"))
        .inner_size(WIDTH, HEIGHT)
        .position(right - WIDTH, top)
        .decorations(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .focused(false)
        .focusable(false)
        .build()?;
    let _ = window.set_ignore_cursor_events(true);

    let id = SHOWING.fetch_add(1, Ordering::AcqRel) + 1;
    let app = app.clone();
    let total = EACH * names.len() as u32 + Duration::from_millis(500);
    std::thread::spawn(move || {
        std::thread::sleep(total);
        if SHOWING.load(Ordering::Acquire) == id {
            if let Some(window) = app.get_webview_window(LABEL) {
                let _ = window.destroy();
            }
        }
    });
    Ok(())
}

/// Percent-encodes a URL query value.
fn encode(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for byte in value.bytes() {
        if byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.' | b'~') {
            out.push(byte as char);
        } else {
            out.push_str(&format!("%{byte:02X}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::encode;

    #[test]
    fn encodes_query_values() {
        assert_eq!(encode("Légende & co"), "L%C3%A9gende%20%26%20co");
        assert_eq!(encode(r#"[{"name":"a"}]"#), "%5B%7B%22name%22%3A%22a%22%7D%5D");
        assert_eq!(encode("fr-FR"), "fr-FR");
    }
}
