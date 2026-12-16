//! A local report the player copies and pastes into an issue. Nothing is sent:
//! the issue link carries no logs, paths or settings.
//!
//! Adapted from VODKA 0.7.6 `diagnostics.rs` (skuza, GPL-3.0-or-later). Krypt
//! keeps its log in the launcher window, so the window passes the lines and
//! the last failure; every line is scrubbed here before the size budget.
mod redact;

use crate::{Config, Launcher, Reply, hardware, process, runtimes, settings, updater};
use redact::Redactor;
use std::{fmt::Write, path::Path};
use tauri::{State, async_runtime};

pub(crate) const ISSUE_URL: &str = concat!(
    "https://github.com/Krypt-Launcher/KryptLauncher/issues/new",
    "?title=The%20game%20closed%20unexpectedly",
    "&body=Paste%20the%20report%20copied%20from%20Krypt%20here%20(Copy%20report)."
);

const MAX_LINES: usize = 120;
const MAX_LINE_BYTES: usize = 4096;
const LOG_BYTES: usize = 24 * 1024;
const REPORT_BYTES: usize = 48 * 1024;
const UNKNOWN: &str = "unknown";

#[tauri::command]
pub(crate) async fn build_diagnostics(
    state: State<'_, Launcher>,
    config: Config,
    failure: Option<String>,
    lines: Vec<String>,
) -> Reply<String> {
    let base = state.base.clone();
    async_runtime::spawn_blocking(move || {
        report(&config, &base, failure.as_deref(), &lines, &hardware::detect())
    })
    .await
    .map_err(|_| "Could not build diagnostics.".to_owned())
}

fn report(config: &Config, base: &Path, failure: Option<&str>, lines: &[String], hw: &hardware::Hardware) -> String {
    let scrub = Redactor::new(&config.paths, base);
    let mut text = format!("Krypt diagnostics\nLauncher {}\n", updater::CURRENT_VERSION);
    for line in hw.report_lines().lines() {
        let _ = writeln!(text, "{}", scrub.line(line));
    }
    // Never serialize Config or free-form paths: only known launch choices.
    let opt = &config.launch;
    let launch = serde_json::json!({
        "console": opt.console, "resolution": opt.resolution, "rt": opt.rt,
        "dlssPreset": opt.dlss_preset, "dlssInt8": opt.dlss_int8,
        "useMfgUnlocker": opt.use_mfg_unlocker, "asyncCompute": opt.async_compute,
        "disableNativeMods": opt.disable_native_mods, "prepareMode": opt.prepare_mode,
        "lazyPipelines": opt.lazy_pipelines, "gpuCrashDiagnostics": opt.gpu_crash_diagnostics,
        "vsync": opt.vsync, "allowTearing": opt.allow_tearing, "ultrawide": opt.ultrawide,
        "mipBias": opt.mip_bias, "streamBudget": opt.stream_budget, "cardBudget": opt.card_budget,
        "keptMipsMb": opt.kept_mips_mb, "subrenderWorkers": opt.subrender_workers,
        "rainFix": opt.rain_fix,
    });
    let _ = writeln!(text, "Launch settings: {launch}");
    let data = &config.paths.data_dir;
    let saved = data
        .is_absolute()
        .then(|| settings::load(data).ok())
        .flatten()
        .and_then(|values| serde_json::to_string(&values).ok());
    let _ = writeln!(text, "Saved game settings: {}", saved.map(|s| scrub.line(&s)).as_deref().unwrap_or(UNKNOWN));
    text.push_str("Runtime verification:\n");
    match process::runtime_dir(&config.paths.larp_exe) {
        Ok(root) => {
            for status in runtimes::list(Some(&root)) {
                let _ = writeln!(text, "{}", status.verification());
            }
        }
        Err(_) => text.push_str("unavailable\n"),
    }
    let _ = writeln!(
        text,
        "Last Play failure (this session): {}",
        failure.map(|f| scrub.line(f)).as_deref().unwrap_or("none")
    );
    text.push_str("\nLog (this session)\n");
    let mut remaining = LOG_BYTES;
    let mut tail = Vec::new();
    for line in lines.iter().rev().take(MAX_LINES) {
        let line = if line.len() > MAX_LINE_BYTES { "[oversized line omitted]".to_owned() } else { scrub.line(line) };
        if line.len() + 1 > remaining {
            break;
        }
        remaining -= line.len() + 1;
        tail.push(line);
    }
    for line in tail.iter().rev() {
        let _ = writeln!(text, "{line}");
    }
    text.truncate(text.floor_char_boundary(REPORT_BYTES));
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_report_never_carries_configured_paths() {
        let temp = tempfile::tempdir().unwrap();
        let mut config = Config::default();
        config.paths.game_dir = temp.path().join("Secret Games").join("GTA");
        config.paths.data_dir = config.paths.game_dir.join("data");
        let game = config.paths.game_dir.display().to_string();
        let lines = vec![format!("ERROR opening {game}\\game.rpf"), "INFO frame 12".to_owned()];
        let hw = hardware::detect();
        let text = report(&config, temp.path(), Some(&format!("Crash in {game}")), &lines, &hw);
        assert!(text.starts_with("Krypt diagnostics\n"));
        assert!(!text.contains("Secret Games"), "{text}");
        assert!(text.contains("<GAME>/game.rpf"), "{text}");
        assert!(text.contains("INFO frame 12"));
        assert!(text.contains("\"console\":\"series-s\""));
    }
}
