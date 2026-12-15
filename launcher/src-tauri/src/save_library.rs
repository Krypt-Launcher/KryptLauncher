//! Krypt's save library: copies of game saves kept in the launcher's own
//! folder, next to its settings and shader cache, so they never live only in
//! the game files.
//!
//! * Library: `<base>/saves/<id>/saves` (the tree exactly as the game wants
//!   it) and `<base>/saves/<id>/entry.json` (name, origin, content digest).
//! * The game reads its saves from `<data>/7952987A/saves` for the first
//!   profile and `<data>/7952987A/profiles/<id>/saves` for the others
//!   (`LARP_SAVES_DIR`, see process.rs). [`target`] gives that same folder.
//!
//! Installing an entry: check the entry against its digest, copy the game's
//! current saves into the library (verified), stage the entry next to the
//! game's folder, swap it in with save_import's rename (which rolls back on
//! failure), then read the installed tree back and compare digests. Nothing
//! is ever erased: removed entries move to `<base>/saves/_deleted`.

use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use anyhow::{Context, Result, bail, ensure};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::save_import::{self, TITLE};

const ENTRY_FILE: &str = "entry.json";
const DELETED: &str = "_deleted";
const MAX_NAME: usize = 60;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Origin {
    /// Added by the player from a folder.
    Imported,
    /// The game's saves, copied on request.
    Snapshot,
    /// The game's saves, copied automatically before an install replaced them.
    Backup,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub id: String,
    pub name: String,
    pub origin: Origin,
    /// Name of the player profile that was active when the entry was made.
    pub profile: String,
    pub created: u64,
    /// Story slots (`SARC*`) and the newest one, as the game dates them.
    pub slots: usize,
    pub newest: u64,
    pub files: u64,
    pub bytes: u64,
    /// SHA-256 over every relative path and file content (see [`digest`]).
    pub digest: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Active {
    /// The folder the game reads for the active profile.
    pub target: PathBuf,
    pub profile: String,
    pub exists: bool,
    pub slots: usize,
    pub newest: u64,
    pub files: u64,
    /// The library entry whose content is exactly what the game has now.
    pub matches: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Library {
    pub root: PathBuf,
    pub entries: Vec<Entry>,
    pub active: Option<Active>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Installed {
    pub entry: Entry,
    /// The library copy of the saves that were replaced, if there were any.
    pub backup: Option<Entry>,
    pub target: PathBuf,
    /// The game already had exactly this save: nothing was copied.
    pub unchanged: bool,
}

pub fn root(base: &Path) -> PathBuf {
    base.join("saves")
}

/// The saves folder the game uses for the active profile (same rule as the
/// environment process.rs gives the game).
pub fn target(data_dir: &Path) -> Result<PathBuf> {
    let title = crate::config::data_dir(data_dir)?.join(TITLE);
    Ok(crate::profiles::title_saves_parent(&title).join("saves"))
}

fn profile_name() -> String {
    crate::profiles::active().map_or_else(String::new, |p| p.name)
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

fn new_id() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    format!("s{nanos:x}")
}

fn clean_name(name: &str, fallback: &str) -> String {
    let name: String = name
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .trim()
        .chars()
        .take(MAX_NAME)
        .collect();
    if name.is_empty() { fallback.to_owned() } else { name }
}

fn plain_dir(path: &Path) -> bool {
    fs::symlink_metadata(path).is_ok_and(|m| m.is_dir() && !m.file_type().is_symlink())
}

/// Files under `dir`, as relative paths with `/` separators, sorted.
fn files(dir: &Path) -> Result<Vec<(String, PathBuf)>> {
    let mut out = Vec::new();
    let mut pending = vec![(dir.to_owned(), String::new())];
    while let Some((path, prefix)) = pending.pop() {
        for entry in fs::read_dir(&path).with_context(|| format!("Reading {}", path.display()))? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            let rel = if prefix.is_empty() { name } else { format!("{prefix}/{name}") };
            let kind = entry.file_type()?;
            if kind.is_dir() {
                pending.push((entry.path(), rel));
            } else if kind.is_file() {
                out.push((rel, entry.path()));
            } else {
                bail!("Links and special files are not allowed in saves: {}", entry.path().display());
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Content digest of a saves tree: every relative path (case-folded, as
/// Windows compares them), its size and its bytes. Returns (files, bytes, digest).
pub fn digest(dir: &Path) -> Result<(u64, u64, String)> {
    let mut hash = Sha256::new();
    let mut count = 0;
    let mut total = 0;
    let mut buf = vec![0u8; 1 << 16];
    for (rel, path) in files(dir)? {
        let mut file = fs::File::open(&path).with_context(|| format!("Opening {}", path.display()))?;
        let size = file.metadata()?.len();
        hash.update(rel.to_lowercase().as_bytes());
        hash.update([0]);
        hash.update(size.to_le_bytes());
        loop {
            let n = file.read(&mut buf)?;
            if n == 0 {
                break;
            }
            hash.update(&buf[..n]);
        }
        count += 1;
        total += size;
    }
    let hex = hash.finalize().iter().map(|b| format!("{b:02x}")).collect();
    Ok((count, total, hex))
}

/// Finds the saves folder in what the player picked: the saves folder itself,
/// its title folder (`7952987A`), a data folder, a game or LarpCity folder,
/// or any folder a few levels above one of those.
pub fn find_saves_dir(picked: &Path) -> Result<PathBuf> {
    let direct = [
        picked.to_owned(),
        picked.join("saves"),
        picked.join(TITLE).join("saves"),
        picked.join("data").join(TITLE).join("saves"),
    ];
    if let Some(found) = direct.into_iter().find(|dir| save_import::story_slots(dir).0 > 0) {
        return Ok(found);
    }
    // Breadth-first, a few levels down, folders named "saves" first.
    let mut level = vec![picked.to_owned()];
    for _ in 0..4 {
        let mut next = Vec::new();
        for dir in &level {
            let mut children: Vec<PathBuf> = fs::read_dir(dir)
                .into_iter()
                .flatten()
                .flatten()
                .map(|e| e.path())
                .filter(|p| plain_dir(p))
                .collect();
            children.sort_by_key(|p| !p.file_name().is_some_and(|n| n.eq_ignore_ascii_case("saves")));
            for child in children {
                if save_import::story_slots(&child).0 > 0 {
                    return Ok(child);
                }
                next.push(child);
            }
        }
        level = next;
    }
    bail!(
        "No story saves found in {}. Pick the folder that holds your saves (…\\7952987A\\saves).",
        picked.display()
    )
}

fn read_entry(dir: &Path) -> Option<Entry> {
    let text = fs::read_to_string(dir.join(ENTRY_FILE)).ok()?;
    let entry: Entry = serde_json::from_str(&text).ok()?;
    (dir.file_name()?.to_str()? == entry.id && plain_dir(&dir.join("saves"))).then_some(entry)
}

fn write_entry(dir: &Path, entry: &Entry) -> Result<()> {
    let text = serde_json::to_string_pretty(entry)?;
    let temp = dir.join(format!("{ENTRY_FILE}.tmp"));
    fs::write(&temp, text)?;
    fs::rename(&temp, dir.join(ENTRY_FILE))?;
    Ok(())
}

fn entries(base: &Path) -> Vec<Entry> {
    let mut list: Vec<Entry> = fs::read_dir(root(base))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_name() != DELETED)
        .filter_map(|e| read_entry(&e.path()))
        .collect();
    list.sort_by(|a, b| b.created.cmp(&a.created));
    list
}

fn entry_dir(base: &Path, id: &str) -> Result<PathBuf> {
    ensure!(
        !id.is_empty() && id.chars().all(|c| c.is_ascii_alphanumeric()),
        "Unknown save"
    );
    Ok(root(base).join(id))
}

fn load(base: &Path, id: &str) -> Result<(PathBuf, Entry)> {
    let dir = entry_dir(base, id)?;
    let entry = read_entry(&dir).context("This save is no longer in the library.")?;
    Ok((dir, entry))
}

/// Everything the Saves page shows. `data_dir` is empty when not chosen yet.
pub fn list(base: &Path, data_dir: &Path) -> Library {
    let entries = entries(base);
    let active = (!data_dir.as_os_str().is_empty())
        .then(|| target(data_dir).ok())
        .flatten()
        .map(|target| {
            let exists = plain_dir(&target);
            let (slots, newest) = save_import::story_slots(&target);
            let (files, _, digest) = if exists { digest(&target).unwrap_or_default() } else { Default::default() };
            let matches = (files > 0)
                .then(|| entries.iter().find(|e| e.digest == digest).map(|e| e.id.clone()))
                .flatten();
            Active { target, profile: profile_name(), exists, slots, newest, files, matches }
        });
    Library { root: root(base), entries, active }
}

/// Copies `from` (a saves tree) into a new library entry and checks the copy.
fn store(base: &Path, from: &Path, name: String, origin: Origin, require_story: bool) -> Result<Entry> {
    let lib = root(base);
    fs::create_dir_all(&lib).with_context(|| format!("Creating {}", lib.display()))?;
    let source = fs::canonicalize(from)?;
    let lib_real = fs::canonicalize(&lib)?;
    ensure!(
        !source.starts_with(&lib_real) && !lib_real.starts_with(&source),
        "Pick a save folder outside Krypt's save library."
    );
    let (src_files, _, src_digest) = digest(from).context("Reading the saves")?;
    ensure!(src_files > 0, "This save folder is empty.");

    let staging = tempfile::Builder::new().prefix(".add-").tempdir_in(&lib)?;
    let staged = staging.path().join("saves");
    save_import::copy_tree(from, &staged).context("Copying the saves into Krypt")?;
    if require_story {
        save_import::validate_staged_saves(&staged)?;
    }
    let (slots, newest) = save_import::story_slots(&staged);
    ensure!(!require_story || slots > 0, "No story saves in {}", from.display());
    let (files, bytes, digest) = digest(&staged)?;
    ensure!(
        files == src_files && digest == src_digest,
        "The copy does not match the original saves. Nothing was added; try again."
    );

    let id = new_id();
    let entry = Entry { id: id.clone(), name, origin, profile: profile_name(), created: now(), slots, newest, files, bytes, digest };
    write_entry(staging.path(), &entry)?;
    let dir = lib.join(&id);
    let kept = staging.keep();
    fs::rename(&kept, &dir).inspect_err(|_| {
        let _ = fs::remove_dir_all(&kept);
    })?;
    Ok(entry)
}

/// Adds the saves found in a folder the player picked.
pub fn add(base: &Path, picked: &Path, name: &str) -> Result<Entry> {
    let saves = find_saves_dir(picked)?;
    let fallback = picked
        .file_name()
        .map_or_else(|| "Save".to_owned(), |n| n.to_string_lossy().into_owned());
    store(base, &saves, clean_name(name, &fallback), Origin::Imported, true)
}

/// Copies the game's current saves into the library.
pub fn snapshot(base: &Path, data_dir: &Path, name: &str) -> Result<Entry> {
    let target = target(data_dir)?;
    ensure!(plain_dir(&target), "The game has no saves yet in {}.", target.display());
    store(base, &target, clean_name(name, "Saves"), Origin::Snapshot, false)
}

/// Installs a library entry where the game reads its saves.
pub fn install(base: &Path, data_dir: &Path, id: &str, backup_name: &str) -> Result<Installed> {
    let (dir, entry) = load(base, id)?;
    let tree = dir.join("saves");
    let (files, _, sum) = digest(&tree)?;
    ensure!(
        files == entry.files && sum == entry.digest,
        "The library copy of \"{}\" changed or is damaged. It was not installed.",
        entry.name
    );
    save_import::validate_staged_saves(&tree)?;

    let target = target(data_dir)?;
    let title = target.parent().context("Save folder")?.to_owned();
    let current = plain_dir(&target).then(|| digest(&target)).transpose()?;
    if current.as_ref().is_some_and(|(_, _, d)| *d == entry.digest) {
        return Ok(Installed { entry, backup: None, target, unchanged: true });
    }

    // 1. The saves being replaced go to the library first, checked.
    let backup = match current {
        Some((n, _, _)) if n > 0 => Some(
            store(base, &target, clean_name(backup_name, "Backup"), Origin::Backup, false)
                .context("Backing up the current saves. Nothing was replaced")?,
        ),
        _ => None,
    };

    // 2. Stage the entry on the game's drive, then swap it in.
    fs::create_dir_all(&title).with_context(|| format!("Creating {}", title.display()))?;
    let staging = tempfile::Builder::new().prefix(".install-").tempdir_in(&title)?;
    let staged = staging.path().join("saves");
    save_import::copy_tree(&tree, &staged).context("Copying the save to the game")?;
    ensure!(
        digest(&staged)?.2 == entry.digest,
        "The copy for the game does not match the library. Nothing was replaced."
    );
    let previous = save_import::install_staged_saves(&staged, &title)?;

    // 3. Read the game's folder back. On a mismatch, put the old saves back.
    let installed = digest(&target).map(|(_, _, d)| d).unwrap_or_default();
    if installed != entry.digest {
        if let Some(previous) = &previous {
            let failed = title.join(format!("saves-failed-{}", now()));
            let _ = fs::rename(&target, &failed);
            fs::rename(previous, &target).with_context(|| {
                format!("The save did not install correctly. Restore your saves from {}", previous.display())
            })?;
        }
        bail!("The installed save does not match the library copy. Your previous saves were put back.");
    }

    // 4. The renamed folder duplicates the checked library backup: drop it.
    //    Without a library backup (nothing to save) it is empty or absent.
    if let Some(previous) = previous {
        if backup.is_some() || fs::read_dir(&previous).map_or(true, |mut d| d.next().is_none()) {
            let _ = fs::remove_dir_all(&previous);
        }
    }
    Ok(Installed { entry, backup, target, unchanged: false })
}

pub fn rename(base: &Path, id: &str, name: &str) -> Result<Entry> {
    let (dir, mut entry) = load(base, id)?;
    entry.name = clean_name(name, &entry.name);
    write_entry(&dir, &entry)?;
    Ok(entry)
}

/// Moves an entry to `_deleted` (never erased).
pub fn remove(base: &Path, id: &str) -> Result<()> {
    let (dir, _) = load(base, id)?;
    let bin = root(base).join(DELETED);
    fs::create_dir_all(&bin)?;
    let mut dest = bin.join(id);
    if dest.exists() {
        dest = bin.join(format!("{id}-{}", now()));
    }
    fs::rename(&dir, &dest).map_err(|e: io::Error| e.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    const SLOT: &str = "profile/game/SARC0001/save";

    fn story(root: &Path, extra: &[(&str, &[u8])]) -> PathBuf {
        let saves = root.join("saves");
        let file = saves.join(SLOT);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(&file, b"story").unwrap();
        for (rel, bytes) in extra {
            let path = saves.join(rel);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, bytes).unwrap();
        }
        saves
    }

    fn game(data: &Path) -> PathBuf {
        data.join(TITLE).join("saves")
    }

    #[test]
    fn finds_saves_from_any_reasonable_pick() {
        let temp = tempfile::tempdir().unwrap();
        let data = temp.path().join("Game").join("data");
        let saves = story(&data.join(TITLE), &[]);
        for pick in [&saves, &data.join(TITLE), &data, &temp.path().join("Game"), &temp.path().to_owned()] {
            assert_eq!(find_saves_dir(pick).unwrap(), saves, "{}", pick.display());
        }
        assert!(find_saves_dir(&temp.path().join("Game").join("data").join(TITLE).join("saves").join("profile").join("missing")).is_err());
    }

    #[test]
    fn add_install_and_back_up_without_losing_anything() {
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path().join("krypt");
        let data = temp.path().join("data");
        // The game already has a save with an extra side file.
        let old = story(&data.join(TITLE), &[("profile/settings.bin", b"old")]);
        let pick = temp.path().join("download");
        story(&pick, &[("profile/game/notes.txt", b"new")]);

        let entry = add(&base, &pick, "Chapitre 3").unwrap();
        assert_eq!(entry.origin, Origin::Imported);
        assert_eq!(entry.files, 2);
        assert!(root(&base).join(&entry.id).join("saves").join(SLOT).is_file());

        let done = install(&base, &data, &entry.id, "Before Chapitre 3").unwrap();
        assert!(!done.unchanged);
        assert_eq!(done.target, old);
        assert_eq!(fs::read(game(&data).join("profile/game/notes.txt")).unwrap(), b"new");
        assert!(!game(&data).join("profile/settings.bin").exists());
        // The replaced saves are in the library, side file included.
        let backup = done.backup.unwrap();
        assert_eq!(backup.origin, Origin::Backup);
        let kept = root(&base).join(&backup.id).join("saves");
        assert_eq!(fs::read(kept.join("profile/settings.bin")).unwrap(), b"old");
        // No leftover folder next to the game's saves.
        let names: Vec<_> = fs::read_dir(data.join(TITLE)).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names, vec![std::ffi::OsString::from("saves")]);

        let library = list(&base, &data);
        assert_eq!(library.entries.len(), 2);
        assert_eq!(library.active.unwrap().matches.as_deref(), Some(entry.id.as_str()));

        // Installing it again changes nothing.
        assert!(install(&base, &data, &entry.id, "x").unwrap().unchanged);
        // And the backup brings the old saves back.
        install(&base, &data, &backup.id, "Before restore").unwrap();
        assert_eq!(fs::read(game(&data).join("profile/settings.bin")).unwrap(), b"old");
    }

    #[test]
    fn a_damaged_library_copy_is_refused_and_the_game_is_untouched() {
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path().join("krypt");
        let data = temp.path().join("data");
        story(&data.join(TITLE), &[]);
        let pick = temp.path().join("pick");
        story(&pick, &[("profile/extra", b"1")]);
        let entry = add(&base, &pick, "").unwrap();
        assert_eq!(entry.name, "pick");
        fs::write(root(&base).join(&entry.id).join("saves").join("profile/extra"), b"2").unwrap();
        assert!(install(&base, &data, &entry.id, "b").is_err());
        assert!(!game(&data).join("profile/extra").exists());
        assert_eq!(list(&base, &data).entries.len(), 1, "no backup made for a refused install");
    }

    #[test]
    fn removed_entries_are_kept_aside_and_ids_cannot_escape() {
        let temp = tempfile::tempdir().unwrap();
        let base = temp.path().join("krypt");
        let pick = temp.path().join("pick");
        story(&pick, &[]);
        let entry = add(&base, &pick, "a").unwrap();
        remove(&base, &entry.id).unwrap();
        assert!(list(&base, Path::new("")).entries.is_empty());
        assert!(root(&base).join(DELETED).join(&entry.id).join("saves").join(SLOT).is_file());
        assert!(load(&base, "../x").is_err());
        assert!(add(&base, &root(&base), "loop").is_err());
    }
}
