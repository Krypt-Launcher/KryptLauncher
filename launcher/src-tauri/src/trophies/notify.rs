//! Tells the player about new trophies: an event for the launcher page
//! (styled toast and optional sound), and, when the launcher is not in
//! front, which is the case while the game is played, the popup over the
//! game ([`super::popup`]), or a Windows notification if it cannot open.

use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use super::{GAME, db::TrophyList, store};

/// The identifier Windows shows notifications under (tauri.conf.json).
pub const APP_ID: &str = "app.krypt.launcher";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unlocked {
    pub id: String,
    pub name: String,
    pub grade: super::db::Grade,
    pub gamerscore: u32,
    pub category: String,
}

pub fn unlocked(app: &AppHandle, base: &Path, ids: &[String], list: &TrophyList) {
    let items: Vec<Unlocked> = ids
        .iter()
        .filter_map(|id| list.get(id))
        .map(|t| Unlocked {
            id: t.id.clone(),
            name: t.name.clone(),
            grade: t.grade,
            gamerscore: t.gamerscore,
            category: t.category.clone(),
        })
        .collect();
    if items.is_empty() {
        return;
    }
    let _ = app.emit("trophy-unlocked", &items);
    let settings = store::load(base, GAME).progress.settings;
    let in_front = app
        .get_webview_window("main")
        .and_then(|w| w.is_focused().ok())
        .unwrap_or(false);
    if !settings.notifications || in_front {
        return;
    }
    let names: Vec<&str> = items.iter().map(|item| item.name.as_str()).collect();
    let language = crate::config::Config::load(base)
        .map(|config| config.language)
        .unwrap_or_else(|_| "auto".into());
    let system = crate::config::system_language();
    match super::popup::show(app, base, &names, &language, system.as_deref()) {
        Ok(()) => return,
        Err(error) => crate::dlss::log(base, &format!("Trophies: popup failed: {error}")),
    }
    for item in &items {
        let grade = match item.grade {
            super::db::Grade::Platinum => "Platine",
            super::db::Grade::Gold => "Or",
            super::db::Grade::Silver => "Argent",
            super::db::Grade::Bronze => "Bronze",
        };
        let result = app
            .notification()
            .builder()
            .title(format!("Trophée obtenu · {grade}"))
            .body(format!("{} · {}G", item.name, item.gamerscore))
            .show();
        if let Err(error) = result {
            crate::dlss::log(
                base,
                &format!("Trophies: Windows notification failed: {error}"),
            );
        }
    }
}

/// Registers Krypt's notification identity for the current user, so Windows
/// shows its notifications with the Krypt name (an app installed without the
/// Store has to do this itself). Harmless when already done.
#[cfg(windows)]
pub fn register_app_id() {
    use windows::Win32::System::Registry::{HKEY_CURRENT_USER, REG_SZ, RegSetKeyValueW};
    use windows::core::{HSTRING, PCWSTR};
    let key = HSTRING::from(format!(r"Software\Classes\AppUserModelId\{APP_ID}"));
    let name = HSTRING::from("DisplayName");
    let value: Vec<u16> = "Krypt".encode_utf16().chain(Some(0)).collect();
    // SAFETY: terminated strings and a buffer of the given byte length.
    let _ = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            PCWSTR(key.as_ptr()),
            PCWSTR(name.as_ptr()),
            REG_SZ.0,
            Some(value.as_ptr().cast()),
            (value.len() * 2) as u32,
        )
    };
}

#[cfg(not(windows))]
pub fn register_app_id() {}
