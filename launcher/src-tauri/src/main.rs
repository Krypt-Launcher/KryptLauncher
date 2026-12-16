#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod bindings;
mod config;
mod cpu;
mod discord_rpc;
mod dlss;
mod dlss5;
mod gfx_profiles;
mod hardware;
mod mods;
mod diagnostics;
mod first_run;
mod pandamart;
mod pcsetup;
mod process;
mod reshade;
mod runtimes;
mod save_import;
mod save_library;
mod settings;
mod shortcut;
mod profiles;
mod stats;
mod trophies;
mod updater;
mod window_state;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use anyhow::{Context, Result, ensure};
use config::{Config, LaunchOptions, validate_path};
use serde::Serialize;
use settings::Values;
use tauri::{AppHandle, Manager, State, WindowEvent, async_runtime};

#[derive(Clone)]
struct Launcher {
    base: PathBuf,
    operations: Arc<Mutex<()>>,
    settings_io: Arc<Mutex<bool>>,
    runner: process::Runner,
    presence: Arc<discord_rpc::Presence>,
    glass: bool,
    tracker: trophies::tracker::Handle,
    /// Started by the quick play shortcut: play at once, window hidden.
    quick_play: bool,
}

type Reply<T> = std::result::Result<T, String>;

fn reply<T>(result: Result<T>) -> Reply<T> {
    result.map_err(|error| format!("{error:#}"))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Bootstrap {
    app_version: String,
    system_language: Option<String>,
    config: Config,
    config_path: PathBuf,
    default_launch: LaunchOptions,
    single_key_actions: &'static [&'static str],
    definitions: Vec<settings::Definition>,
    notice: Option<String>,
    glass: bool,
    quick_play: bool,
    /// No launcher-config.json yet: show the guided setup until it is finished.
    first_run: bool,
}

#[tauri::command]
fn bootstrap(state: State<'_, Launcher>) -> Bootstrap {
    let config_path = state.base.join("launcher-config.json");
    let first_run = first_run::no_config(&config_path);
    let (config, notice) = match Config::load(&state.base) {
        Ok(config) => (config, None),
        Err(error) => (Config::initial(&state.base), Some(format!("{error:#}"))),
    };
    let notice_is_none = notice.is_none();
    Bootstrap {
        app_version: updater::CURRENT_VERSION.to_owned(),
        system_language: config::system_language(),
        config,
        config_path,
        default_launch: LaunchOptions::default(),
        single_key_actions: bindings::SINGLE_KEY_ACTIONS,
        definitions: settings::definitions(),
        notice,
        glass: state.glass,
        quick_play: state.quick_play,
        first_run: first_run && notice_is_none,
    }
}

#[tauri::command]
fn hardware_info() -> hardware::Hardware {
    hardware::detect()
}

#[tauri::command]
fn check_path(key: String, path: PathBuf) -> Reply<()> {
    reply(validate_path(&key, &path))
}

// The mutex serializes saves. A transition to frozen waits for the last
// writer, then releases the mutex so a late IPC cannot block the UI thread
// (including CloseRequested) during a download.
fn settings_write(io: &Mutex<bool>) -> Reply<std::sync::MutexGuard<'_, bool>> {
    let frozen = io.lock().unwrap();
    if *frozen {
        return Err("An update is in progress".into());
    }
    Ok(frozen)
}

fn freeze_for_update<T>(io: &Mutex<bool>, update: impl FnOnce() -> Result<T>) -> Result<T> {
    *io.lock().unwrap() = true;
    let result = update();
    // On success the replacement process owns settings from now on.
    if result.is_err() {
        *io.lock().unwrap() = false;
    }
    result
}

#[test]
fn updater_drains_saves_rejects_late_writes_and_reopens_only_on_failure() {
    let io = Mutex::new(false);
    let writer = settings_write(&io).unwrap();
    std::thread::scope(|scope| {
        let child = scope.spawn(|| freeze_for_update(&io, || -> Result<()> {
            assert!(settings_write(&io).is_err());
            anyhow::bail!("simulated update failure")
        }));
        assert!(!child.is_finished());
        drop(writer);
        assert!(child.join().unwrap().is_err());
    });
    assert!(settings_write(&io).is_ok());
    freeze_for_update(&io, || Ok(())).unwrap();
    assert!(settings_write(&io).is_err());
}

#[tauri::command]
fn save_config(app: AppHandle, state: State<'_, Launcher>, config: Config) -> Reply<()> {
    let _lock = settings_write(&state.settings_io)?;
    // Keep the trophy tracker on the runtime folder of the chosen krypt.exe.
    state.tracker.lock().unwrap_or_else(|e| e.into_inner()).root =
        process::runtime_dir(&config.paths.larp_exe).ok();
    if let Some(memory) = app.try_state::<window_state::Memory>() {
        memory.set_enabled(config.remember_window_state);
    }
    reply(config.save(&state.base))
}

/// Applies a graphics profile: writes the game settings and the launch
/// options, then reads both files back (`gfx_profiles`).
#[tauri::command]
fn apply_graphics_profile(
    state: State<'_, Launcher>,
    config: Config,
    changes: Values,
    launch_keys: Vec<String>,
) -> Reply<Vec<gfx_profiles::Check>> {
    let _lock = settings_write(&state.settings_io)?;
    Ok(gfx_profiles::apply(&state.base, &config, &changes, &launch_keys))
}

#[tauri::command]
fn load_settings(state: State<'_, Launcher>, data_dir: PathBuf) -> Reply<Values> {
    let _lock = state.settings_io.lock().unwrap();
    reply(config::data_dir(&data_dir).and_then(|dir| settings::load(&dir)))
}

#[tauri::command]
fn save_settings(state: State<'_, Launcher>, data_dir: PathBuf, changes: Values) -> Reply<Values> {
    let _lock = settings_write(&state.settings_io)?;
    reply(config::data_dir(&data_dir).and_then(|dir| settings::save(&dir, &changes)))
}

#[tauri::command]
fn load_bindings(
    state: State<'_, Launcher>,
    bindings_path: PathBuf,
    game_dir: PathBuf,
    data_dir: PathBuf,
) -> Reply<bindings::BindingsPayload> {
    let _lock = state.settings_io.lock().unwrap();
    let target = bindings::resolve_path(&bindings_path, &game_dir, &data_dir, &state.base);
    reply(bindings::load(&target))
}

#[tauri::command]
fn save_bindings(
    state: State<'_, Launcher>,
    bindings_path: PathBuf,
    game_dir: PathBuf,
    data_dir: PathBuf,
    expected: bindings::Source,
    bindings: bindings::Bindings,
) -> Reply<bindings::BindingsPayload> {
    let _lock = settings_write(&state.settings_io)?;
    reply(bindings::write_resolved(
        &bindings_path, &game_dir, &data_dir, &state.base, Some(&expected),
        |path| bindings::edit(path, &expected, Some(bindings.clone())),
    ))
}

#[tauri::command]
fn reset_bindings(
    state: State<'_, Launcher>,
    bindings_path: PathBuf,
    game_dir: PathBuf,
    data_dir: PathBuf,
    expected: bindings::Source,
) -> Reply<bindings::BindingsPayload> {
    let _lock = settings_write(&state.settings_io)?;
    reply(bindings::write_resolved(
        &bindings_path, &game_dir, &data_dir, &state.base, Some(&expected),
        |path| bindings::edit(path, &expected, None),
    ))
}

#[tauri::command]
fn start_process(
    app: AppHandle,
    state: State<'_, Launcher>,
    config: Config,
    kind: process::Kind,
    changes: Values,
) -> Reply<()> {
    let _operation = state
        .operations
        .try_lock()
        .map_err(|_| "Runtime installation is in progress".to_owned())?;
    let _settings = state.settings_io.lock().unwrap();
    reply(state.runner.start(app, &state.base, config, kind, changes))
}

#[tauri::command]
fn stop_process(state: State<'_, Launcher>) -> Reply<()> {
    reply(state.runner.stop())
}

#[tauri::command]
async fn runtime_status(larp_exe: PathBuf) -> Reply<Vec<runtimes::Status>> {
    async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&larp_exe).ok();
        runtimes::list(root.as_deref())
    })
    .await
    .map_err(|error| error.to_string())
}

fn runtime_operation(
    state: &Launcher,
    exe: &Path,
    action: impl FnOnce(&Path) -> Result<()>,
) -> Result<Vec<runtimes::Status>> {
    let _operation = state
        .operations
        .try_lock()
        .map_err(|_| anyhow::anyhow!("An installation is already in progress"))?;
    ensure!(
        !state.runner.busy(),
        "Stop the current LARP operation before installing runtimes"
    );
    let root = process::runtime_dir(exe)?;
    action(&root)?;
    Ok(runtimes::list(Some(&root)))
}

#[tauri::command]
async fn install_runtimes(
    app: AppHandle,
    state: State<'_, Launcher>,
    larp_exe: PathBuf,
    id: Option<String>,
) -> Reply<Vec<runtimes::Status>> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        reply(runtime_operation(&state, &larp_exe, |root| {
            runtimes::install(&app, root, id.as_deref())
        }))
    })
    .await
    .map_err(|error| error.to_string())?
}

/// PandaMart (Leering, GPL-3.0): what is installed beside krypt.exe.
#[tauri::command]
fn pandamart_status(larp_exe: PathBuf) -> Reply<pandamart::Status> {
    reply(process::runtime_dir(&larp_exe).map(|root| pandamart::status(&root)))
}

/// The latest PandaMart release on GitHub. Nothing is downloaded.
#[tauri::command]
async fn pandamart_latest() -> Reply<pandamart::Release> {
    async_runtime::spawn_blocking(|| reply(pandamart::latest()))
        .await
        .map_err(|error| error.to_string())?
}

/// Downloads the latest PandaMart release and installs it in `mods`. Only
/// when the player clicks Install or Update.
#[tauri::command]
async fn pandamart_install(state: State<'_, Launcher>, larp_exe: PathBuf) -> Reply<pandamart::Record> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        reply((|| {
            let _operation = state
                .operations
                .try_lock()
                .map_err(|_| anyhow::anyhow!("An installation is already in progress"))?;
            ensure!(!state.runner.busy(), "Close the game before installing mods");
            pandamart::install(&process::runtime_dir(&larp_exe)?)
        })())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn pandamart_remove(state: State<'_, Launcher>, larp_exe: PathBuf) -> Reply<()> {
    reply((|| {
        ensure!(!state.runner.busy(), "Close the game before removing mods");
        pandamart::remove(&process::runtime_dir(&larp_exe)?)
    })())
}

/// Creates or removes the quick play desktop shortcut.
#[tauri::command]
async fn desktop_shortcut(remove: bool) -> Reply<shortcut::Outcome> {
    async_runtime::spawn_blocking(move || reply(shortcut::edit(remove)))
        .await
        .map_err(|error| error.to_string())?
}

/// Shows the launcher after a quick play start that needs the player.
#[tauri::command]
fn show_main_window(app: AppHandle) -> Reply<()> {
    reply((|| {
        let window = app.get_webview_window("main").context("The launcher window is missing")?;
        window.show()?;
        window.unminimize()?;
        window.set_focus()?;
        Ok(())
    })())
}

/// Closes the launcher once a quick play session is over.
#[tauri::command]
fn quit_launcher(app: AppHandle) {
    app.exit(0);
}

/// Download sizes for the download prompt, asked from the official servers
/// when a package has no pinned size. Nothing is downloaded.
#[tauri::command]
async fn runtime_download_sizes(ids: Vec<String>) -> Reply<Vec<runtimes::DownloadSize>> {
    async_runtime::spawn_blocking(move || Ok(runtimes::download_sizes(&ids)))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn import_runtime(
    app: AppHandle,
    state: State<'_, Launcher>,
    larp_exe: PathBuf,
    id: String,
    files: Vec<PathBuf>,
) -> Reply<Vec<runtimes::Status>> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        reply(runtime_operation(&state, &larp_exe, |root| {
            runtimes::import(&app, root, &id, &files)
        }))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn check_update() -> Reply<updater::UpdateInfo> {
    async_runtime::spawn_blocking(|| reply(updater::check()))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn previous_releases() -> Reply<Vec<updater::UpdateInfo>> {
    async_runtime::spawn_blocking(|| reply(updater::previous_releases()))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    state: State<'_, Launcher>,
    larp_exe: PathBuf,
    version: Option<String>,
) -> Reply<updater::UpdateInfo> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        reply((|| {
            let _operation = state
                .operations
                .try_lock()
                .map_err(|_| anyhow::anyhow!("Another installation or update is already in progress"))?;
            ensure!(
                !state.runner.busy(),
                "Stop Krypt before installing an update"
            );
            freeze_for_update(&state.settings_io, || {
                updater::install_and_restart(&app, &state.base, &larp_exe, version.as_deref())
            })
        })())
    })
    .await
    .map_err(|error| error.to_string())?
}

/// Community links the launcher may open. Only these fixed URLs are accepted.
const COMMUNITY_LINKS: &[(&str, &str)] = &[
    ("discord", "https://discord.gg/PAzqCp5sev"),
    ("releases", "https://github.com/morodevx/Krypt/releases"),
    ("larpcity-releases", "https://github.com/larpcity/larp/releases"),
    ("nvidia-driver", "https://www.nvidia.com/en-us/geforce/drivers/"),
    ("defender-history", "windowsdefender://threat/"),
    ("pandamart", "https://github.com/Leering/PandaMart/releases"),
    ("issues", diagnostics::ISSUE_URL),
];

/// The folder `krypt.exe` runs from (its runtimes, the MFG ini), or the
/// launcher's own folder when krypt.exe is not chosen yet.
fn runtime_root(state: &Launcher, config: &Config) -> PathBuf {
    process::runtime_dir(&config.paths.larp_exe).unwrap_or_else(|_| state.base.clone())
}

#[tauri::command]
async fn pc_checks(state: State<'_, Launcher>, config: Config, console: String, texture: String) -> Reply<Vec<pcsetup::Check>> {
    let root = runtime_root(&state, &config);
    async_runtime::spawn_blocking(move || pcsetup::run_checks(&config, &root, &console, &texture))
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn pc_fix(state: State<'_, Launcher>, config: Config, id: String) -> Reply<String> {
    let root = runtime_root(&state, &config);
    let result = async_runtime::spawn_blocking(move || pcsetup::apply(&id, &config, &root))
        .await
        .map_err(|error| error.to_string())?;
    reply(result)
}

#[tauri::command]
fn find_saves(data_dir: PathBuf, extra: Option<PathBuf>) -> Vec<pcsetup::SaveSource> {
    pcsetup::find_saves(&data_dir, extra.as_deref())
}

#[tauri::command]
fn import_saves(state: State<'_, Launcher>, source: PathBuf, data_dir: PathBuf) -> Reply<String> {
    // Match start_process's lock order and hold both locks through the swap.
    let _operation = state
        .operations
        .try_lock()
        .map_err(|_| "Another launcher operation is in progress".to_owned())?;
    let _settings = state.settings_io.lock().unwrap();
    if state.runner.busy() {
        return Err("Stop the current operation before importing saves.".into());
    }
    reply(save_import::import_saves(&source, &data_dir))
}

/// Holds the same locks as an import and refuses while the game runs, so a
/// save is never swapped under a running game.
fn save_operation<T>(state: &Launcher, action: impl FnOnce(&Path) -> Result<T>) -> Reply<T> {
    let _operation = state
        .operations
        .try_lock()
        .map_err(|_| "Another launcher operation is in progress".to_owned())?;
    let _settings = state.settings_io.lock().unwrap();
    if state.runner.busy() {
        return Err("Close the game before changing saves.".into());
    }
    reply(action(&state.base))
}

#[tauri::command]
async fn save_library(state: State<'_, Launcher>, data_dir: PathBuf) -> Reply<save_library::Library> {
    let base = state.base.clone();
    async_runtime::spawn_blocking(move || save_library::list(&base, &data_dir))
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn save_library_add(state: State<'_, Launcher>, source: PathBuf, name: String) -> Reply<save_library::Entry> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || save_operation(&state, |base| save_library::add(base, &source, &name)))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn save_library_snapshot(state: State<'_, Launcher>, data_dir: PathBuf, name: String) -> Reply<save_library::Entry> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || save_operation(&state, |base| save_library::snapshot(base, &data_dir, &name)))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn save_library_install(
    state: State<'_, Launcher>,
    data_dir: PathBuf,
    id: String,
    backup_name: String,
) -> Reply<save_library::Installed> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        save_operation(&state, |base| save_library::install(base, &data_dir, &id, &backup_name))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn save_library_rename(state: State<'_, Launcher>, id: String, name: String) -> Reply<save_library::Entry> {
    reply(save_library::rename(&state.base, &id, &name))
}

#[tauri::command]
fn save_library_remove(state: State<'_, Launcher>, id: String) -> Reply<()> {
    save_operation(&state, |base| save_library::remove(base, &id))
}

#[tauri::command]
fn open_save_library(state: State<'_, Launcher>) -> Reply<()> {
    let dir = save_library::root(&state.base);
    reply(fs::create_dir_all(&dir).context("Creating the save library").and_then(|_| open_directory(&dir)))
}

#[tauri::command]
fn open_game_saves(data_dir: PathBuf) -> Reply<()> {
    reply((|| {
        ensure!(data_dir.is_absolute(), "Choose the data folder in Settings first.");
        let dir = save_library::target(&data_dir)?;
        fs::create_dir_all(&dir)?;
        open_directory(&dir)
    })())
}

#[tauri::command]
fn open_link(name: String) -> Reply<()> {
    reply((|| {
        let url = COMMUNITY_LINKS
            .iter()
            .find(|(key, _)| *key == name)
            .map(|(_, url)| *url)
            .context("Unknown link")?;
        let explorer = std::env::var_os("WINDIR")
            .map(PathBuf::from)
            .context("The Windows folder could not be located")?
            .join("explorer.exe");
        process::command(explorer)
            .arg(url)
            .spawn()
            .context("Opening the link in your browser")?;
        Ok(())
    })())
}

#[tauri::command]
fn list_mods(config: Config) -> mods::ModList {
    mods::list(&config)
}

// Serialize changes with Play, shader preparation, save imports and updates.
fn change_mod<T>(state: &Launcher, change: impl FnOnce() -> Result<T>) -> Reply<T> {
    let _operation = state.operations.try_lock()
        .map_err(|_| "Another launcher operation is in progress".to_owned())?;
    if state.runner.busy() {
        return Err("Stop the current operation before changing mods.".into());
    }
    reply(change())
}

#[tauri::command]
fn check_mods_dir(config: Config, path: PathBuf) -> Reply<PathBuf> {
    reply(mods::validate_extra_dir(&config, &path))
}

#[tauri::command]
fn toggle_mod(state: State<'_, Launcher>, config: Config, path: PathBuf, enabled: bool) -> Reply<PathBuf> {
    change_mod(&state, || mods::set_enabled(&config, &path, enabled))
}

#[tauri::command]
fn toggle_vise(state: State<'_, Launcher>, config: Config, enabled: bool) -> Reply<()> {
    change_mod(&state, || mods::set_vise_enabled(&config, enabled))
}

#[tauri::command]
fn toggle_vise_item(state: State<'_, Launcher>, config: Config, kind: String, name: String, enabled: bool) -> Reply<()> {
    change_mod(&state, || mods::set_vise_item_enabled(&config, &kind, &name, enabled))
}

#[tauri::command]
fn open_mods_folder(config: Config, kind: String) -> Reply<()> {
    reply((|| {
        let dir = mods::open_target(&config, &kind)?;
        open_directory(&dir)
    })())
}

/// Play sessions measured by Krypt, for the Statistics page.
#[tauri::command]
fn stats_view(state: State<'_, Launcher>) -> stats::Stats {
    stats::load(&profiles::root(&state.base))
}

#[tauri::command]
fn profiles_list(state: State<'_, Launcher>) -> profiles::Profiles {
    profiles::load(&state.base)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct ProfileSummary {
    #[serde(flatten)]
    profile: profiles::Profile,
    seconds: u64,
    trophies: usize,
}

/// Every profile with its play time and trophy count, for the profile list.
#[tauri::command]
fn profiles_overview(state: State<'_, Launcher>) -> (String, Vec<ProfileSummary>) {
    let all = profiles::load(&state.base);
    let list = all
        .profiles
        .iter()
        .map(|p| {
            let dir = profiles::dir_of(&state.base, &p.id);
            let stats = stats::load(&dir);
            let seconds = stats.archived_seconds + stats.sessions.iter().map(|s| s.seconds).sum::<u64>();
            let trophies = trophies::store::load(&dir, trophies::GAME).progress.unlocked.len();
            ProfileSummary { profile: p.clone(), seconds, trophies }
        })
        .collect();
    (all.active, list)
}

#[tauri::command]
fn profiles_create(state: State<'_, Launcher>, name: String) -> Reply<profiles::Profiles> {
    reply(profiles::create(&state.base, &name))
}

#[tauri::command]
fn profiles_rename(state: State<'_, Launcher>, id: String, name: String) -> Reply<profiles::Profiles> {
    reply(profiles::rename(&state.base, &id, &name))
}

/// The game's data folder for this title, where profile saves live.
fn title_dir(state: &Launcher) -> Option<PathBuf> {
    let config = Config::load(&state.base).ok()?;
    config::data_dir(&config.paths.data_dir).ok().map(|d| d.join(save_import::TITLE))
}

/// Switches player. Refused while the game runs; the new profile starts
/// reading game events from now, so it never inherits another player's.
#[tauri::command]
fn profiles_switch(state: State<'_, Launcher>, id: String) -> Reply<profiles::Profiles> {
    if state.runner.playing() {
        return reply(Err(anyhow::anyhow!("Close the game before changing player.")));
    }
    let result = profiles::switch(&state.base, &id).and_then(|p| {
        let root = profiles::root(&state.base);
        let runtime = state.tracker.lock().unwrap_or_else(|e| e.into_inner()).root.clone();
        if let Some(runtime) = runtime {
            let events = runtime.join(trophies::tracker::EVENTS_FILE);
            let size = fs::metadata(&events).map(|m| m.len()).unwrap_or(0);
            trophies::change(&root, |progress, _| {
                progress.events_offset = size;
                Ok(())
            })?;
            let rules = trophies::rules::load(&root, trophies::GAME);
            trophies::rules::write_watch_file(&runtime, &rules)?;
        }
        Ok(p)
    });
    reply(result)
}

#[tauri::command]
fn profiles_delete(state: State<'_, Launcher>, id: String) -> Reply<profiles::Profiles> {
    if state.runner.playing() {
        return reply(Err(anyhow::anyhow!("Close the game before deleting a profile.")));
    }
    let title = title_dir(&state);
    reply(profiles::delete(&state.base, title.as_deref(), &id))
}

/// Called by the UI when the game starts or stops. Errors are returned so the
/// dashboard can show "Discord not reachable", but they never block the game.
#[tauri::command]
async fn discord_update(
    state: State<'_, Launcher>,
    mode: discord_rpc::Mode,
    started_at: Option<u64>,
    language: Option<String>,
) -> Reply<()> {
    let config = discord_rpc::load(language.as_deref().unwrap_or("en"));
    let presence = state.presence.clone();
    let result = async_runtime::spawn_blocking(move || presence.update(&config, mode, started_at)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn dlss_status(state: State<'_, Launcher>, larp_exe: PathBuf) -> Reply<dlss::Status> {
    let base = state.base.clone();
    let result = async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&larp_exe)?;
        Ok(dlss::status(&base, &root))
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

/// Saves the current DLSS files. The UI calls this before every DLSS update.
#[tauri::command]
async fn dlss_backup(state: State<'_, Launcher>, larp_exe: PathBuf, reason: String) -> Reply<Option<dlss::Backup>> {
    let base = state.base.clone();
    let result = async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&larp_exe)?;
        dlss::backup(&base, &root, &reason)
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn dlss_restore(state: State<'_, Launcher>, larp_exe: PathBuf, id: String) -> Reply<dlss::Backup> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&larp_exe)?;
            dlss::restore(&state.base, &root, &id)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

// DLSS 5: a file the player adds themselves (see dlss5.rs). Every change
// goes through `change_mod`, so it never runs while the game is running.

#[tauri::command]
async fn dlss5_status(state: State<'_, Launcher>, config: Config) -> Reply<dlss5::Status> {
    let base = state.base.clone();
    let result = async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&config.paths.larp_exe)?;
        let key = dlss5::game_key(&config.paths.game_dir);
        Ok(dlss5::status(&base, &root, &key, dlss5::verify_signature))
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

/// DLSS 5 copies that NVIDIA's driver installed on this PC.
#[tauri::command]
async fn dlss5_find_in_driver() -> Reply<Vec<PathBuf>> {
    async_runtime::spawn_blocking(dlss5::find_in_driver).await.map_err(|error| error.to_string())
}

#[tauri::command]
async fn dlss5_inspect(path: PathBuf) -> Reply<dlss5::Inspection> {
    let result = async_runtime::spawn_blocking(move || {
        dlss5::inspect(&path, dlss5::verify_signature).map(|(inspection, _)| inspection)
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn dlss5_import(state: State<'_, Launcher>, config: Config, path: PathBuf, force: bool) -> Reply<dlss5::HistoryEntry> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&config.paths.larp_exe)?;
            let key = dlss5::game_key(&config.paths.game_dir);
            dlss5::import(&state.base, &root, &key, &path, force, dlss5::verify_signature)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn dlss5_use_version(state: State<'_, Launcher>, config: Config, sha256: String) -> Reply<dlss5::HistoryEntry> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&config.paths.larp_exe)?;
            let key = dlss5::game_key(&config.paths.game_dir);
            dlss5::use_version(&state.base, &root, &key, &sha256, dlss5::verify_signature)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn dlss5_set_enabled(state: State<'_, Launcher>, config: Config, enabled: bool) -> Reply<()> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&config.paths.larp_exe)?;
            let key = dlss5::game_key(&config.paths.game_dir);
            dlss5::set_enabled(&state.base, &root, &key, enabled, dlss5::verify_signature)?;
            let _lock = state.settings_io.lock().unwrap();
            dlss5::sync_setting(&config::data_dir(&config.paths.data_dir)?, enabled)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn dlss5_remove(state: State<'_, Launcher>, config: Config) -> Reply<Option<String>> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&config.paths.larp_exe)?;
            let key = dlss5::game_key(&config.paths.game_dir);
            let backup = dlss5::remove(&state.base, &root, &key)?;
            let _lock = state.settings_io.lock().unwrap();
            dlss5::sync_setting(&config::data_dir(&config.paths.data_dir)?, false)?;
            Ok(backup)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn dlss5_check_placed(state: State<'_, Launcher>, config: Config, sha256: String) -> Reply<dlss5::Placed> {
    let base = state.base.clone();
    let result = async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&config.paths.larp_exe)?;
        Ok(dlss5::check_placed(&base, &root, &sha256))
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

/// Starts a new launcher as administrator (Windows asks first), then closes this one.
#[tauri::command]
fn relaunch_as_admin(app: tauri::AppHandle) -> Reply<()> {
    reply((|| {
        #[cfg(windows)]
        {
            use std::os::windows::ffi::OsStrExt;
            use windows::Win32::UI::Shell::ShellExecuteW;
            use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
            use windows::core::{PCWSTR, w};
            let exe = std::env::current_exe().context("Finding the launcher")?;
            let wide: Vec<u16> = exe.as_os_str().encode_wide().chain(Some(0)).collect();
            // SAFETY: NUL-terminated strings that live for the call.
            let result = unsafe {
                ShellExecuteW(None, w!("runas"), PCWSTR(wide.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL)
            };
            anyhow::ensure!(result.0 as isize > 32, "Windows did not start Krypt as administrator");
            app.exit(0);
            Ok(())
        }
        #[cfg(not(windows))]
        {
            let _ = app;
            anyhow::bail!("Only available on Windows")
        }
    })())
}

// Trophies (see trophies/). Reads and writes are quick local file work.

/// Tells the tracker which runtime folder to watch (the page calls it with the config).
#[tauri::command]
fn trophies_track(state: State<'_, Launcher>, config: Config) -> Reply<()> {
    let root = process::runtime_dir(&config.paths.larp_exe).ok();
    state.tracker.lock().unwrap_or_else(|e| e.into_inner()).root = root;
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TrackerView {
    state: trophies::tracker::TrackerState,
    events: Vec<trophies::tracker::Event>,
}

#[tauri::command]
fn trophies_tracker(state: State<'_, Launcher>) -> TrackerView {
    let shared = state.tracker.lock().unwrap_or_else(|e| e.into_inner());
    TrackerView {
        state: shared.state.clone(),
        events: shared.events.iter().rev().cloned().collect(),
    }
}

#[tauri::command]
fn trophies_rules(state: State<'_, Launcher>) -> Vec<trophies::rules::Rule> {
    trophies::rules::load(&profiles::root(&profiles::root(&state.base)), trophies::GAME)
}

/// Adds a trigger rule, and refreshes the memory rules file the launch reads.
#[tauri::command]
fn trophies_add_rule(state: State<'_, Launcher>, config: Config, rule: trophies::rules::Rule) -> Reply<Vec<trophies::rules::Rule>> {
    reply((|| {
        let list = trophies::db::load(&profiles::root(&profiles::root(&state.base)), trophies::GAME);
        let build = dlss5::game_key(&config.paths.game_dir);
        let rule = trophies::rules::prepare(rule, &list, &build)?;
        let rules = trophies::rules::add(&profiles::root(&profiles::root(&state.base)), trophies::GAME, rule)?;
        if let Ok(root) = process::runtime_dir(&config.paths.larp_exe) {
            trophies::rules::write_watch_file(&root, &rules)?;
        }
        Ok(rules)
    })())
}

#[tauri::command]
fn trophies_remove_rule(state: State<'_, Launcher>, config: Config, id: String) -> Reply<Vec<trophies::rules::Rule>> {
    reply((|| {
        let rules = trophies::rules::remove(&profiles::root(&profiles::root(&state.base)), trophies::GAME, &id)?;
        if let Ok(root) = process::runtime_dir(&config.paths.larp_exe) {
            trophies::rules::write_watch_file(&root, &rules)?;
        }
        Ok(rules)
    })())
}

/// Reveals one more hint level (Trophy Hunter mode), up to 3.
#[tauri::command]
async fn trophies_reveal_hint(state: State<'_, Launcher>, id: String) -> Reply<u8> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || {
        trophies::change(&base, |p, list| {
            anyhow::ensure!(list.get(&id).is_some(), "Unknown trophy");
            let level = p.hints.entry(id).or_insert(0);
            *level = (*level + 1).min(3);
            Ok(*level)
        })
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_view(state: State<'_, Launcher>) -> Reply<trophies::View> {
    let base = profiles::root(&profiles::root(&state.base));
    async_runtime::spawn_blocking(move || trophies::view(&base)).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn trophies_settings(state: State<'_, Launcher>, settings: trophies::store::Settings) -> Reply<()> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::set_settings(&base, settings)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_debug_unlock(state: State<'_, Launcher>, ids: Vec<String>) -> Reply<Vec<String>> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::debug_unlock(&base, &ids)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

/// Shows the in-game trophy popup after `delay_ms`, the time to switch to
/// the game, whatever is in front. Nothing is unlocked.
#[tauri::command]
fn trophies_test_popup(app: tauri::AppHandle, state: State<'_, Launcher>, name: String, delay_ms: u64) {
    let base = state.base.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(delay_ms.min(30_000)));
        let language = config::Config::load(&base)
            .map(|config| config.language)
            .unwrap_or_else(|_| "auto".into());
        let system = config::system_language();
        match trophies::popup::show(&app, &base, &[name.as_str()], &language, system.as_deref()) {
            Ok(()) => dlss::log(&base, "Trophies: test popup shown"),
            Err(error) => dlss::log(&base, &format!("Trophies: test popup failed: {error}")),
        }
    });
}

#[tauri::command]
async fn trophies_xbox_link(state: State<'_, Launcher>, xbox_id: String, trophy: Option<String>) -> Reply<()> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::xbox_link(&base, &xbox_id, trophy.as_deref())).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_reset(state: State<'_, Launcher>, ids: Vec<String>) -> Reply<usize> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::reset(&base, &ids)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_export(state: State<'_, Launcher>, path: PathBuf) -> Reply<()> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::export(&base, &path)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_import(state: State<'_, Launcher>, path: PathBuf) -> Reply<usize> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::import(&base, &path)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_restore(state: State<'_, Launcher>, id: String) -> Reply<()> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::restore(&base, &id).map(|_| ())).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn trophies_install_list(state: State<'_, Launcher>, path: PathBuf) -> Reply<String> {
    let base = profiles::root(&profiles::root(&state.base));
    let result = async_runtime::spawn_blocking(move || trophies::install_list(&base, &path)).await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

#[tauri::command]
async fn reshade_status(state: State<'_, Launcher>, larp_exe: PathBuf) -> Reply<reshade::Status> {
    let base = state.base.clone();
    let result = async_runtime::spawn_blocking(move || {
        let root = process::runtime_dir(&larp_exe)?;
        Ok(reshade::status(&base, &root))
    })
    .await;
    reply(result.map_err(anyhow::Error::from).and_then(|r| r))
}

/// Runs a ReShade change while no game or other launcher operation is running.
async fn reshade_change<T: Send + 'static>(
    state: State<'_, Launcher>,
    larp_exe: PathBuf,
    change: impl FnOnce(&Path, &Path) -> Result<T> + Send + 'static,
) -> Reply<T> {
    let state = state.inner().clone();
    async_runtime::spawn_blocking(move || {
        change_mod(&state, || {
            let root = process::runtime_dir(&larp_exe)?;
            change(&state.base, &root)
        })
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn reshade_install(
    state: State<'_, Launcher>,
    larp_exe: PathBuf,
    preset: String,
    replace_foreign: bool,
) -> Reply<String> {
    reshade_change(state, larp_exe, move |base, root| {
        reshade::install(base, root, &preset, replace_foreign)
    })
    .await
}

#[tauri::command]
async fn reshade_set_preset(state: State<'_, Launcher>, larp_exe: PathBuf, preset: String) -> Reply<()> {
    reshade_change(state, larp_exe, move |base, root| reshade::set_preset(base, root, &preset)).await
}

#[tauri::command]
async fn reshade_uninstall(state: State<'_, Launcher>, larp_exe: PathBuf) -> Reply<()> {
    reshade_change(state, larp_exe, reshade::uninstall).await
}

#[tauri::command]
async fn reshade_restore(state: State<'_, Launcher>, larp_exe: PathBuf, id: String) -> Reply<()> {
    reshade_change(state, larp_exe, move |base, root| reshade::restore(base, root, &id)).await
}

fn open_directory(path: &Path) -> Result<()> {
    let explorer = std::env::var_os("WINDIR")
        .map(PathBuf::from)
        .context("The Windows folder could not be located")?
        .join("explorer.exe");
    process::command(explorer)
        .arg(path)
        .spawn()
        .with_context(|| format!("Opening {}", path.display()))?;
    Ok(())
}

#[tauri::command]
fn open_logs(state: State<'_, Launcher>) -> Reply<()> {
    let logs = state.base.join("logs");
    reply(fs::create_dir_all(&logs).context("Creating the logs folder").and_then(|_| open_directory(&logs)))
}

#[tauri::command]
fn open_cache(path: PathBuf) -> Reply<()> {
    reply((|| {
        validate_path("cacheDir", &path)?;
        ensure!(path.is_dir(), "The cache folder does not exist yet. Prepare shaders first.");
        open_directory(&path)
    })())
}

/// Opens the game folder (the one holding the game executable) in Explorer.
#[tauri::command]
fn open_game_dir(path: PathBuf) -> Reply<()> {
    reply(validate_path("gameDir", &path).and_then(|_| open_directory(&path)))
}

/// Opens the folder holding settings.ini and the saves (`<data>\7952987A`).
#[tauri::command]
fn open_config_dir(data_dir: PathBuf) -> Reply<()> {
    reply((|| {
        ensure!(data_dir.is_absolute(), "Choose the data folder in Settings first.");
        let dir = config::data_dir(&data_dir)?.join(save_import::TITLE);
        open_directory(&dir)
    })())
}

#[test]
fn open_game_dir_rejects_a_folder_without_the_game() {
    let temp = tempfile::tempdir().unwrap();
    assert!(open_game_dir(temp.path().to_owned()).is_err());
    assert!(open_config_dir(PathBuf::from("relative")).is_err());
}

#[test]
fn open_cache_rejects_missing_or_relative_paths_without_creating_them() {
    let temp = tempfile::tempdir().unwrap();
    let missing = temp.path().join("missing");
    assert!(open_cache(missing.clone()).is_err());
    assert!(!missing.exists());
    assert!(open_cache(PathBuf::from(".")).is_err());
}

/// The build's identity (`build.rs`), kept in the executable as
/// `Krypt-BUILD-ID:<id>;` for scripts/build-release.ps1 to check.
#[used]
static BUILD_ID: &str = concat!("Krypt-BUILD-ID:", env!("KRYPT_BUILD_ID"), ";");

#[cfg(windows)]
fn window_error_message(error: &str, runtime_available: bool) -> String {
    let mut message = format!("Krypt could not open the launcher window.\n\n{error}");
    if !runtime_available {
        message.push_str(
            "\n\nThe launcher uses Microsoft Edge WebView2 to display its interface. \
             Windows could not detect the runtime. Install or repair the Evergreen WebView2 Runtime, \
             then reopen the launcher.\n\nhttps://developer.microsoft.com/en-us/microsoft-edge/webview2/",
        );
    }
    message
}

#[cfg(windows)]
fn show_window_error(error: &tauri::Error) {
    use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW};
    use windows::core::{HSTRING, w};

    let message = window_error_message(&error.to_string(), tauri::webview_version().is_ok());
    // The webview failed to open, so there is no parent window or web UI to show this error.
    unsafe {
        let _ = MessageBoxW(None, &HSTRING::from(message), w!("Krypt Launcher"), MB_OK | MB_ICONERROR);
    }
}

#[cfg(all(test, windows))]
#[test]
fn webview_guidance_only_appears_when_runtime_detection_fails() {
    let missing = window_error_message("window creation failed", false);
    assert!(missing.contains("window creation failed"));
    assert!(missing.contains("Evergreen WebView2 Runtime"));
    let other = window_error_message("access denied", true);
    assert!(other.contains("access denied"));
    assert!(!other.contains("WebView2"));
}

fn main() {
    std::hint::black_box(BUILD_ID);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            updater::cleanup_old_launcher();
            let legacy = Path::new("F:/UserData/larp-launcher");
            let portable = std::env::current_exe()
                .ok()
                .and_then(|exe| exe.parent().map(Path::to_owned))
                .filter(|dir| portable_directory(dir));
            let base = if let Some(dir) = portable {
                dir
            } else if use_legacy_directory(legacy, cfg!(debug_assertions)) {
                legacy.to_owned()
            } else {
                app.path().app_config_dir()?
            };
            let webview_data = base.join("webview");
            fs::create_dir_all(&webview_data)?;
            let glass = hardware::windows_11();
            profiles::set_base(&base);
            let runner = process::Runner::default();
            let tracker = trophies::tracker::Handle::default();
            {
                let playing_runner = runner.clone();
                let handle = app.handle().clone();
                let notify_base = base.clone();
                trophies::tracker::start(
                    base.clone(),
                    tracker.clone(),
                    move || playing_runner.playing(),
                    Box::new(move |ids, list| trophies::notify::unlocked(&handle, &notify_base, ids, list)),
                );
            }
            {
                let playing_runner = runner.clone();
                stats::start(base.clone(), move || playing_runner.playing());
            }
            trophies::notify::register_app_id();
            {
                let playing_runner = runner.clone();
                trophies::popup::start_test_hotkey(app.handle().clone(), base.clone(), move || playing_runner.playing());
            }
            app.manage(Launcher {
                base,
                operations: Arc::default(),
                settings_io: Arc::default(),
                runner,
                presence: Arc::default(),
                glass,
                tracker,
                quick_play: shortcut::quick_play_requested(),
            });
            let window = &app.config().app.windows[0];
            let make = |visible: bool| {
                let mut builder = tauri::WebviewWindowBuilder::from_config(app, window)?
                    .data_directory(webview_data.clone())
                    .visible(visible);
                if glass {
                    // Frosted glass over the desktop, like Windows 11 apps.
                    builder = builder
                        .transparent(true)
                        .background_color(tauri::window::Color(0, 0, 0, 0))
                        .effects(tauri::utils::config::WindowEffectsConfig {
                            effects: vec![tauri::window::Effect::Acrylic],
                            ..Default::default()
                        });
                }
                builder.build()
            };
            // Built hidden so the remembered place is set before it shows;
            // WebView2 can refuse a hidden window, so retry visible then.
            let result = make(false).or_else(|error| {
                eprintln!("Creating the hidden launcher window failed, retrying visible: {error}");
                if app.get_webview_window("main").is_some() {
                    return Err(error);
                }
                make(true)
            });
            #[cfg(windows)]
            if let Err(error) = &result {
                show_window_error(error);
            }
            let webview = result?;
            window_state::restore(app.handle(), &webview);
            // Quick play keeps the window hidden; it shows only if Play fails.
            if !shortcut::quick_play_requested() {
                webview.show()?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            window_state::event(window, event);
            if let WindowEvent::CloseRequested { api, .. } = event {
                if !updater::begin_close() {
                    api.prevent_close();
                    return;
                }
                let _ = window.state::<Launcher>().runner.stop();
            }
        })
        .invoke_handler(tauri::generate_handler![
            desktop_shortcut,
            show_main_window,
            quit_launcher,
            first_run::inspect_game_dir,
            diagnostics::build_diagnostics,
            pandamart_status,
            pandamart_latest,
            pandamart_install,
            pandamart_remove,
            bootstrap,
            hardware_info,
            check_path,
            save_config,
            load_settings,
            apply_graphics_profile,
            save_settings,
            load_bindings,
            save_bindings,
            reset_bindings,
            start_process,
            stop_process,
            runtime_status,
            runtime_download_sizes,
            install_runtimes,
            import_runtime,
            check_update,
            previous_releases,
            install_update,
            open_logs,
            open_cache,
            open_game_dir,
            open_config_dir,
            save_library,
            save_library_add,
            save_library_snapshot,
            save_library_install,
            save_library_rename,
            save_library_remove,
            open_save_library,
            open_game_saves,
            list_mods,
            check_mods_dir,
            toggle_mod,
            open_mods_folder,
            toggle_vise,
            toggle_vise_item,
            open_link,
            pc_checks,
            pc_fix,
            find_saves,
            import_saves,
            stats_view,
            profiles_list,
            profiles_overview,
            profiles_create,
            profiles_rename,
            profiles_switch,
            profiles_delete,
            discord_update,
            dlss_status,
            dlss_backup,
            dlss_restore,
            dlss5_status,
            dlss5_inspect,
            dlss5_find_in_driver,
            dlss5_import,
            dlss5_use_version,
            dlss5_set_enabled,
            dlss5_remove,
            dlss5_check_placed,
            relaunch_as_admin,
            trophies_view,
            trophies_rules,
            trophies_add_rule,
            trophies_remove_rule,
            trophies_reveal_hint,
            trophies_track,
            trophies_tracker,
            trophies_settings,
            trophies_debug_unlock,
            trophies_test_popup,
            trophies_xbox_link,
            trophies_reset,
            trophies_export,
            trophies_import,
            trophies_restore,
            trophies_install_list,
            reshade_status,
            reshade_install,
            reshade_set_preset,
            reshade_uninstall,
            reshade_restore,
        ])
        .run(tauri::generate_context!())
        .expect("LARP Launcher failed to start");
}

// Preserve existing installations without selecting a developer-specific drive
// on a new player's PC just because a folder happens to exist there.
fn use_legacy_directory(dir: &Path, debug: bool) -> bool {
    dir.join("launcher-config.json").is_file() || (debug && dir.parent().is_some_and(Path::is_dir))
}

#[test]
fn release_only_reuses_an_existing_legacy_configuration() {
    let tmp = tempfile::tempdir().unwrap();
    let old = tmp.path().join("larp-launcher");
    assert!(use_legacy_directory(&old, true));
    assert!(!use_legacy_directory(&old, false));
    fs::create_dir(&old).unwrap();
    assert!(!use_legacy_directory(&old, false));
    fs::write(old.join("launcher-config.json"), b"{}").unwrap();
    assert!(use_legacy_directory(&old, false));
}

fn portable_directory(dir: &Path) -> bool {
    dir.join("launcher-config.json").is_file() || dir.join("krypt-portable.txt").is_file()
}

#[test]
fn portable_mode_accepts_a_marker_or_an_existing_configuration() {
    let temp = tempfile::tempdir().unwrap();
    let dir = temp.path();
    assert!(!portable_directory(dir));
    let marker = dir.join("krypt-portable.txt");
    fs::write(&marker, b"").unwrap();
    assert!(portable_directory(dir));
    assert!(!dir.join("launcher-config.json").exists());
    fs::remove_file(&marker).unwrap();
    fs::create_dir(&marker).unwrap();
    assert!(!portable_directory(dir));
    fs::write(dir.join("launcher-config.json"), b"{}").unwrap();
    assert!(portable_directory(dir));
}
