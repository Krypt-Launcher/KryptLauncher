//! Graphics profiles (launcher/src/gfxProfiles.ts): write a profile's game
//! settings to `settings.ini` and its launch options to the launcher config,
//! then read both files back from disk and report, setting by setting, what
//! is really there. The launcher shows a setting as applied only when this
//! read-back found it.

use std::path::Path;

use anyhow::Result;
use serde::Serialize;

use crate::{
    config::{self, Config},
    settings::{self, DEFAULT, Values},
};

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Check {
    pub key: String,
    pub wanted: String,
    /// The value read back; `None` when the file could not be read.
    pub found: Option<String>,
    pub ok: bool,
    /// Why the setting could not be written or read, when it failed.
    pub error: Option<String>,
}

fn check(key: &str, wanted: &str, found: Result<String, String>) -> Check {
    match found {
        Ok(found) => Check {
            key: key.into(),
            wanted: wanted.into(),
            ok: found == wanted,
            error: None,
            found: Some(found),
        },
        Err(error) => Check {
            key: key.into(),
            wanted: wanted.into(),
            found: None,
            ok: false,
            error: Some(error),
        },
    }
}

/// A launch option of `config.launch` as text, for the comparison.
fn launch_value(config: &Config, key: &str) -> Option<String> {
    let value = serde_json::to_value(&config.launch).ok()?;
    match value.get(key)? {
        serde_json::Value::String(text) => Some(text.clone()),
        other => Some(other.to_string()),
    }
}

/// Writes then verifies. `config` already carries the profile's launch
/// options; `launch_keys` names those to verify (camelCase, as the launcher
/// config stores them). Each file is handled on its own: a failure in one is
/// reported on its settings and does not stop the other.
pub fn apply(base: &Path, config: &Config, changes: &Values, launch_keys: &[String]) -> Vec<Check> {
    let mut checks = Vec::new();

    if !changes.is_empty() {
        let written = config::data_dir(&config.paths.data_dir)
            .and_then(|dir| settings::save(&dir, changes).map(|_| dir));
        let read = written.and_then(|dir| settings::load(&dir));
        for (key, wanted) in changes {
            let found = match &read {
                Ok(values) => Ok(values.get(key).cloned().unwrap_or_else(|| DEFAULT.into())),
                Err(error) => Err(format!("{error:#}")),
            };
            checks.push(check(key, wanted, found));
        }
    }

    if !launch_keys.is_empty() {
        let read = config.save(base).and_then(|()| Config::load(base));
        for key in launch_keys {
            let wanted = launch_value(config, key).unwrap_or_default();
            let found = match &read {
                Ok(saved) => launch_value(saved, key).ok_or_else(|| format!("Unknown launch option {key}")),
                Err(error) => Err(format!("{error:#}")),
            };
            checks.push(check(key, &wanted, found));
        }
    }
    checks
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, Config) {
        let temp = tempfile::tempdir().unwrap();
        let mut config = Config::default();
        config.paths.data_dir = temp.path().join("data");
        std::fs::create_dir_all(&config.paths.data_dir).unwrap();
        (temp, config)
    }

    #[test]
    fn writes_and_reads_back_every_setting() {
        let (temp, mut config) = setup();
        config.launch.console = "series-x".into();
        let changes = Values::from([
            ("upscaler".into(), "dlss".into()),
            ("upscaler_mode".into(), "quality".into()),
            ("motion_blur".into(), DEFAULT.into()),
        ]);
        let checks = apply(temp.path(), &config, &changes, &["console".into()]);
        assert_eq!(checks.len(), 4);
        assert!(checks.iter().all(|c| c.ok), "{checks:?}");
        let console = checks.iter().find(|c| c.key == "console").unwrap();
        assert_eq!(console.found.as_deref(), Some("series-x"));
        let saved = settings::load(&temp.path().join("data")).unwrap();
        assert_eq!(saved["upscaler_mode"], "quality");
    }

    #[test]
    fn an_invalid_value_is_reported_and_nothing_is_shown_as_applied() {
        let (temp, config) = setup();
        let changes = Values::from([
            ("upscaler".into(), "dlss".into()),
            ("upscaler_mode".into(), "sharpest".into()),
        ]);
        let checks = apply(temp.path(), &config, &changes, &[]);
        assert_eq!(checks.len(), 2);
        assert!(checks.iter().all(|c| !c.ok && c.error.is_some()), "{checks:?}");
    }
}
