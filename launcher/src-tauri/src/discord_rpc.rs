//! Discord Rich Presence over Discord's local IPC socket.
//!
//! The launcher talks to the Discord desktop app on the same PC (named pipe
//! `\\.\pipe\discord-ipc-N` on Windows, a Unix socket elsewhere). No token and
//! no network: Discord itself shows the activity. Each frame is
//! `[opcode: u32 LE][length: u32 LE][JSON]`. Opcode 0 is the handshake, 1 a
//! command or its reply, 2 a close with a reason.
//!
//! The settings live in `discord-presence.json` beside the launcher's config.

use std::{
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub const FILE: &str = "discord-presence.json";
const MAX_FRAME: usize = 64 * 1024;

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(default, rename_all = "camelCase")]
pub struct DiscordConfig {
    pub enabled: bool,
    pub application_id: String,
    /// First line while playing.
    pub details: String,
    /// Second line while playing.
    pub state: String,
    /// Show a presence while only the launcher is open.
    pub show_in_launcher: bool,
    /// First line while only the launcher is open.
    pub launcher_details: String,
    pub show_elapsed: bool,
    pub large_image: String,
    pub large_text: String,
    pub small_image: String,
    pub small_text: String,
    pub button1_label: String,
    pub button1_url: String,
    pub button2_label: String,
    pub button2_url: String,
}

/// Krypt's own Discord application (made by M&M Dev). Players can still
/// enter another one in the Discord page.
pub const KRYPT_APPLICATION_ID: &str = "1581778481870540982";

impl Default for DiscordConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            application_id: KRYPT_APPLICATION_ID.into(),
            details: "Joue à GTA VI".into(),
            state: "Vice City".into(),
            show_in_launcher: true,
            launcher_details: "Dans le launcher".into(),
            show_elapsed: true,
            large_image: "krypt".into(),
            large_text: "Krypt".into(),
            small_image: String::new(),
            small_text: String::new(),
            button1_label: "Rejoindre le Discord".into(),
            button1_url: "https://discord.gg/PAzqCp5sev".into(),
            button2_label: String::new(),
            button2_url: String::new(),
        }
    }
}

/// What the player is doing, as the launcher sees it.
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    Off,
    Launcher,
    Playing,
}

/// Everything shown in Discord is Krypt's own and fixed; the player only
/// chooses whether it is on. Older files with custom texts keep only their
/// on/off choice.
pub fn load(dir: &Path) -> DiscordConfig {
    let enabled = fs::read_to_string(dir.join(FILE))
        .ok()
        .and_then(|text| serde_json::from_str::<DiscordConfig>(&text).ok())
        .map_or(true, |saved| saved.enabled);
    DiscordConfig { enabled, ..DiscordConfig::default() }
}

pub fn save(dir: &Path, config: &DiscordConfig) -> Result<()> {
    validate(config)?;
    fs::create_dir_all(dir).with_context(|| format!("Could not create {}", dir.display()))?;
    let path = dir.join(FILE);
    let temp = dir.join(format!("{FILE}.tmp"));
    fs::write(&temp, serde_json::to_vec_pretty(config)?)
        .with_context(|| format!("Could not write {}", temp.display()))?;
    fs::rename(&temp, &path).with_context(|| format!("Could not save {}", path.display()))
}

/// Discord's limits: texts of 2 to 128 characters, button labels up to 32,
/// button links over https, an application ID of 17 to 20 digits.
pub fn validate(config: &DiscordConfig) -> Result<()> {
    let id = config.application_id.trim();
    if config.enabled || !id.is_empty() {
        ensure!(
            (17..=20).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_digit()),
            "The Application ID must be 17 to 20 digits (Discord Developer Portal > your application > General Information)."
        );
    }
    for (name, text) in [
        ("Details", &config.details),
        ("State", &config.state),
        ("Launcher text", &config.launcher_details),
        ("Large image text", &config.large_text),
        ("Small image text", &config.small_text),
    ] {
        let count = text.trim().chars().count();
        ensure!(
            count == 0 || (2..=128).contains(&count),
            "{name} must be 2 to 128 characters."
        );
    }
    for (label, url) in [
        (&config.button1_label, &config.button1_url),
        (&config.button2_label, &config.button2_url),
    ] {
        let (label, url) = (label.trim(), url.trim());
        if label.is_empty() && url.is_empty() {
            continue;
        }
        ensure!(
            (1..=32).contains(&label.chars().count()),
            "A button label must be 1 to 32 characters."
        );
        ensure!(
            url.starts_with("https://") && url.len() <= 512,
            "A button link must start with https://."
        );
    }
    Ok(())
}

fn text(value: &str) -> Option<String> {
    let value = value.trim();
    (value.chars().count() >= 2).then(|| value.to_owned())
}

/// The activity Discord should show, or `None` to clear it.
pub fn activity(config: &DiscordConfig, mode: Mode, started_at: Option<u64>) -> Option<Value> {
    if !config.enabled {
        return None;
    }
    let mut activity = serde_json::Map::new();
    activity.insert("type".into(), json!(0));
    match mode {
        Mode::Off => return None,
        Mode::Launcher => {
            if !config.show_in_launcher {
                return None;
            }
            if let Some(details) = text(&config.launcher_details) {
                activity.insert("details".into(), json!(details));
            }
        }
        Mode::Playing => {
            if let Some(details) = text(&config.details) {
                activity.insert("details".into(), json!(details));
            }
            if let Some(state) = text(&config.state) {
                activity.insert("state".into(), json!(state));
            }
            if config.show_elapsed {
                let start = started_at.unwrap_or_else(now_secs);
                activity.insert("timestamps".into(), json!({ "start": start }));
            }
        }
    }
    let mut assets = serde_json::Map::new();
    for (key, value) in [
        ("large_image", &config.large_image),
        ("large_text", &config.large_text),
        ("small_image", &config.small_image),
        ("small_text", &config.small_text),
    ] {
        if let Some(value) = text(value) {
            assets.insert(key.into(), json!(value));
        }
    }
    if !assets.is_empty() {
        activity.insert("assets".into(), Value::Object(assets));
    }
    let buttons: Vec<Value> = [
        (&config.button1_label, &config.button1_url),
        (&config.button2_label, &config.button2_url),
    ]
    .into_iter()
    .filter(|(label, url)| !label.trim().is_empty() && url.trim().starts_with("https://"))
    .map(|(label, url)| json!({ "label": label.trim(), "url": url.trim() }))
    .collect();
    if !buttons.is_empty() {
        activity.insert("buttons".into(), Value::Array(buttons));
    }
    Some(Value::Object(activity))
}

pub fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn encode(op: u32, payload: &Value) -> Vec<u8> {
    let body = payload.to_string().into_bytes();
    let mut frame = Vec::with_capacity(8 + body.len());
    frame.extend_from_slice(&op.to_le_bytes());
    frame.extend_from_slice(&(body.len() as u32).to_le_bytes());
    frame.extend_from_slice(&body);
    frame
}

pub fn read_frame(reader: &mut impl Read) -> Result<(u32, Value)> {
    let mut header = [0u8; 8];
    reader
        .read_exact(&mut header)
        .context("Discord closed the connection")?;
    let op = u32::from_le_bytes(header[..4].try_into().unwrap());
    let len = u32::from_le_bytes(header[4..].try_into().unwrap()) as usize;
    ensure!(len <= MAX_FRAME, "Discord sent an oversized reply");
    let mut body = vec![0u8; len];
    reader
        .read_exact(&mut body)
        .context("Discord closed the connection")?;
    Ok((
        op,
        serde_json::from_slice(&body).context("Discord sent an unreadable reply")?,
    ))
}

trait Stream: Read + Write + Send {}
impl<T: Read + Write + Send> Stream for T {}

fn socket_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    #[cfg(windows)]
    for i in 0..10 {
        paths.push(PathBuf::from(format!(r"\\.\pipe\discord-ipc-{i}")));
    }
    #[cfg(not(windows))]
    {
        let mut dirs: Vec<PathBuf> = ["XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"]
            .iter()
            .filter_map(|key| std::env::var_os(key).map(PathBuf::from))
            .collect();
        dirs.push(PathBuf::from("/tmp"));
        let snaps: Vec<PathBuf> = dirs
            .iter()
            .flat_map(|dir| {
                [
                    dir.clone(),
                    dir.join("app/com.discordapp.Discord"),
                    dir.join("snap.discord"),
                ]
            })
            .collect();
        for dir in snaps {
            for i in 0..10 {
                paths.push(dir.join(format!("discord-ipc-{i}")));
            }
        }
    }
    paths
}

fn open_socket() -> Result<Box<dyn Stream>> {
    for path in socket_paths() {
        #[cfg(windows)]
        if let Ok(file) = fs::OpenOptions::new().read(true).write(true).open(&path) {
            return Ok(Box::new(file));
        }
        #[cfg(unix)]
        if let Ok(stream) = std::os::unix::net::UnixStream::connect(&path) {
            return Ok(Box::new(stream));
        }
    }
    bail!("Discord is not running on this PC (open the Discord app and try again).")
}

struct Connection {
    stream: Box<dyn Stream>,
    client_id: String,
    nonce: u64,
}

impl Connection {
    fn open(client_id: &str) -> Result<Self> {
        let mut stream = open_socket()?;
        stream.write_all(&encode(0, &json!({ "v": 1, "client_id": client_id })))?;
        let (op, reply) = read_frame(&mut stream)?;
        check_reply(op, &reply)?;
        ensure!(
            reply["evt"] == "READY",
            "Discord did not accept the connection."
        );
        Ok(Self {
            stream,
            client_id: client_id.to_owned(),
            nonce: 0,
        })
    }

    fn set_activity(&mut self, activity: Option<Value>) -> Result<()> {
        self.nonce += 1;
        let payload = json!({
            "cmd": "SET_ACTIVITY",
            "args": { "pid": std::process::id(), "activity": activity },
            "nonce": format!("krypt-{}-{}", now_secs(), self.nonce),
        });
        self.stream.write_all(&encode(1, &payload))?;
        let (op, reply) = read_frame(&mut self.stream)?;
        check_reply(op, &reply)
    }
}

fn check_reply(op: u32, reply: &Value) -> Result<()> {
    if op == 2 || reply["evt"] == "ERROR" {
        let code = reply["code"]
            .as_i64()
            .or_else(|| reply["data"]["code"].as_i64())
            .unwrap_or(0);
        let message = reply["message"]
            .as_str()
            .or_else(|| reply["data"]["message"].as_str())
            .unwrap_or("unknown error");
        if code == 4000 || message.to_ascii_lowercase().contains("client id") {
            bail!("Discord rejected the Application ID. Check it in the Discord Developer Portal.");
        }
        bail!("Discord refused the presence: {message} ({code}).");
    }
    Ok(())
}

/// One connection kept open while the launcher runs: Discord clears the
/// activity as soon as it closes.
#[derive(Default)]
pub struct Presence {
    connection: Mutex<Option<Connection>>,
}

impl Presence {
    pub fn update(
        &self,
        config: &DiscordConfig,
        mode: Mode,
        started_at: Option<u64>,
    ) -> Result<()> {
        let mut slot = self
            .connection
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let activity = activity(config, mode, started_at);
        let id = config.application_id.trim();
        if activity.is_none() || id.is_empty() {
            if let Some(mut connection) = slot.take() {
                let _ = connection.set_activity(None);
            }
            return Ok(());
        }
        if slot.as_ref().is_some_and(|c| c.client_id != id) {
            *slot = None;
        }
        // One retry: Discord may have restarted since the last update.
        for attempt in 0..2 {
            if slot.is_none() {
                *slot = Some(Connection::open(id)?);
            }
            match slot.as_mut().unwrap().set_activity(activity.clone()) {
                Ok(()) => return Ok(()),
                Err(error) if attempt == 0 => {
                    let _ = error;
                    *slot = None;
                }
                Err(error) => {
                    *slot = None;
                    return Err(error);
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn enabled() -> DiscordConfig {
        DiscordConfig {
            enabled: true,
            application_id: "123456789012345678".into(),
            ..DiscordConfig::default()
        }
    }

    #[test]
    fn frames_round_trip() {
        let frame = encode(1, &json!({ "cmd": "SET_ACTIVITY" }));
        assert_eq!(&frame[..4], &1u32.to_le_bytes());
        let (op, value) = read_frame(&mut frame.as_slice()).unwrap();
        assert_eq!(op, 1);
        assert_eq!(value["cmd"], "SET_ACTIVITY");
    }

    #[test]
    fn oversized_frames_are_refused() {
        let mut frame = 1u32.to_le_bytes().to_vec();
        frame.extend_from_slice(&(MAX_FRAME as u32 + 1).to_le_bytes());
        assert!(read_frame(&mut frame.as_slice()).is_err());
    }

    #[test]
    fn defaults_are_valid_and_switch_off_works() {
        let mut config = DiscordConfig::default();
        validate(&config).unwrap();
        assert!(activity(&config, Mode::Playing, None).is_some());
        config.enabled = false;
        assert!(activity(&config, Mode::Playing, None).is_none());
    }

    #[test]
    fn validation_follows_discord_limits() {
        validate(&enabled()).unwrap();
        let mut bad = enabled();
        bad.application_id = "abc".into();
        assert!(validate(&bad).is_err());
        let mut bad = enabled();
        bad.details = "x".into();
        assert!(validate(&bad).is_err());
        let mut bad = enabled();
        bad.state = "y".repeat(129);
        assert!(validate(&bad).is_err());
        let mut bad = enabled();
        bad.button1_url = "http://example.com".into();
        assert!(validate(&bad).is_err());
        let mut bad = enabled();
        bad.button2_label = "z".repeat(33);
        bad.button2_url = "https://example.com".into();
        assert!(validate(&bad).is_err());
    }

    #[test]
    fn playing_activity_has_lines_timer_assets_and_buttons() {
        let value = activity(&enabled(), Mode::Playing, Some(1_700_000_000)).unwrap();
        assert_eq!(value["details"], "Joue à GTA VI");
        assert_eq!(value["state"], "Vice City");
        assert_eq!(value["timestamps"]["start"], 1_700_000_000u64);
        assert_eq!(value["assets"]["large_image"], "krypt");
        assert_eq!(value["buttons"][0]["url"], "https://discord.gg/PAzqCp5sev");
        assert!(value["assets"].get("small_image").is_none());
    }

    #[test]
    fn launcher_mode_and_off() {
        let mut config = enabled();
        let value = activity(&config, Mode::Launcher, None).unwrap();
        assert_eq!(value["details"], "Dans le launcher");
        assert!(value.get("timestamps").is_none());
        config.show_in_launcher = false;
        assert!(activity(&config, Mode::Launcher, None).is_none());
        assert!(activity(&config, Mode::Off, None).is_none());
        config.show_elapsed = false;
        assert!(
            activity(&config, Mode::Playing, None)
                .unwrap()
                .get("timestamps")
                .is_none()
        );
    }

    #[test]
    fn errors_name_a_bad_application_id() {
        let error =
            check_reply(2, &json!({ "code": 4000, "message": "Invalid Client ID" })).unwrap_err();
        assert!(error.to_string().contains("Application ID"));
        assert!(check_reply(1, &json!({ "evt": "READY" })).is_ok());
    }

    #[test]
    fn only_the_switch_is_kept() {
        let dir = tempfile::tempdir().unwrap();
        assert!(load(dir.path()).enabled, "on by default");
        let mut config = enabled();
        config.enabled = false;
        config.state = "Leonida".into();
        save(dir.path(), &config).unwrap();
        let back = load(dir.path());
        assert!(!back.enabled);
        assert_eq!(back.state, DiscordConfig::default().state);
        assert_eq!(back.application_id, KRYPT_APPLICATION_ID);
    }
}
