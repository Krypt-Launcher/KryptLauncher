//! The trophy list of a game: names, grades, gamerscore, hidden flags,
//! categories. One list ships inside the launcher; a newer valid list saved
//! under `<launcher>/trophies/db/` replaces it (see `install_list`).

use std::{collections::HashSet, fs, path::Path};

use anyhow::{Context, Result, ensure};
use serde::{Deserialize, Serialize};

/// The list built into this version of the launcher.
pub const BUILT_IN: &str = include_str!("../../resources/trophies/gta6.json");
pub const SCHEMA: u32 = 1;

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Grade {
    Bronze,
    Silver,
    Gold,
    Platinum,
}

impl Grade {
    /// PlayStation trophy points, used for the level bar.
    pub fn points(self) -> u32 {
        match self {
            Grade::Bronze => 15,
            Grade::Silver => 30,
            Grade::Gold => 90,
            Grade::Platinum => 300,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Trophy {
    pub id: String,
    pub order: u32,
    pub name: String,
    pub description: String,
    pub grade: Grade,
    pub gamerscore: u32,
    pub hidden: bool,
    pub category: String,
    /// False when public lists do not agree yet on how it unlocks.
    pub confirmed: bool,
    /// The game's own achievement id, once known (filled by list updates).
    #[serde(default)]
    pub xbox_id: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TrophyList {
    pub schema: u32,
    pub game: String,
    /// A sortable date, `YYYY-MM-DD`, compared to pick the newest list.
    pub list_version: String,
    #[serde(default)]
    pub sources: Vec<String>,
    #[serde(default)]
    pub note: String,
    pub trophies: Vec<Trophy>,
}

impl TrophyList {
    pub fn platinum(&self) -> Option<&Trophy> {
        self.trophies.iter().find(|t| t.grade == Grade::Platinum)
    }

    pub fn get(&self, id: &str) -> Option<&Trophy> {
        self.trophies.iter().find(|t| t.id == id)
    }
}

/// Parses and checks a list. A list that fails any check is never used.
pub fn parse(text: &str) -> Result<TrophyList> {
    let list: TrophyList =
        serde_json::from_str(text).context("The trophy list is not valid JSON")?;
    validate(&list)?;
    Ok(list)
}

pub fn validate(list: &TrophyList) -> Result<()> {
    ensure!(
        list.schema == SCHEMA,
        "Unsupported trophy list format {}",
        list.schema
    );
    ensure!(!list.trophies.is_empty(), "The trophy list is empty");
    ensure!(
        list.list_version.len() == 10 && list.list_version.as_bytes()[4] == b'-',
        "The trophy list has no valid version date"
    );
    let mut ids = HashSet::new();
    for trophy in &list.trophies {
        ensure!(
            !trophy.id.is_empty()
                && trophy
                    .id
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'),
            "Invalid trophy id {:?}",
            trophy.id
        );
        ensure!(
            ids.insert(trophy.id.as_str()),
            "Trophy {} is listed twice",
            trophy.id
        );
        ensure!(
            !trophy.name.trim().is_empty(),
            "Trophy {} has no name",
            trophy.id
        );
    }
    let platinums = list
        .trophies
        .iter()
        .filter(|t| t.grade == Grade::Platinum)
        .count();
    ensure!(
        platinums <= 1,
        "A list cannot have more than one platinum trophy"
    );
    Ok(())
}

/// The list to use for `game`: a saved update when it is valid and newer
/// than the built-in one, else the built-in list.
pub fn load(base: &Path, game: &str) -> TrophyList {
    let built_in = parse(BUILT_IN).expect("the built-in trophy list is valid (tested)");
    let saved = fs::read_to_string(update_path(base, game))
        .ok()
        .and_then(|text| parse(&text).ok())
        .filter(|list| list.game == game && list.list_version > built_in.list_version);
    saved.unwrap_or(built_in)
}

fn update_path(base: &Path, game: &str) -> std::path::PathBuf {
    base.join("trophies")
        .join("db")
        .join(format!("{game}.json"))
}

/// Saves a newer list (already downloaded or imported). Refuses an invalid,
/// foreign or older list. Returns the version now in use.
pub fn install_list(base: &Path, game: &str, text: &str) -> Result<String> {
    let list = parse(text)?;
    ensure!(list.game == game, "This trophy list is for another game");
    let current = load(base, game);
    ensure!(
        list.list_version > current.list_version,
        "This list ({}) is not newer than the one in use ({})",
        list.list_version,
        current.list_version
    );
    let path = update_path(base, game);
    fs::create_dir_all(path.parent().unwrap()).context("Creating the trophy list folder")?;
    let temp = path.with_extension("json.tmp");
    fs::write(&temp, text).context("Saving the trophy list")?;
    fs::rename(&temp, &path).context("Saving the trophy list")?;
    Ok(list.list_version)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn built_in_list_is_complete() {
        let list = parse(BUILT_IN).unwrap();
        assert_eq!(list.game, "gta6");
        assert_eq!(list.trophies.len(), 55);
        assert_eq!(
            list.trophies.iter().map(|t| t.gamerscore).sum::<u32>(),
            1000
        );
        assert_eq!(list.platinum().unwrap().id, "vice-got-a-price");
        let mut orders: Vec<u32> = list.trophies.iter().map(|t| t.order).collect();
        orders.dedup();
        assert_eq!(orders.len(), 55);
    }

    #[test]
    fn only_a_newer_valid_list_replaces_the_built_in_one() {
        let base = tempfile::tempdir().unwrap();
        let mut list = parse(BUILT_IN).unwrap();
        let same = serde_json::to_string(&list).unwrap();
        assert!(install_list(base.path(), "gta6", &same).is_err());

        list.list_version = "2099-01-01".into();
        list.trophies[1].xbox_id = Some("12".into());
        let newer = serde_json::to_string(&list).unwrap();
        assert_eq!(
            install_list(base.path(), "gta6", &newer).unwrap(),
            "2099-01-01"
        );
        assert_eq!(
            load(base.path(), "gta6").trophies[1].xbox_id.as_deref(),
            Some("12")
        );

        let mut broken = list.clone();
        broken.list_version = "2100-01-01".into();
        broken.trophies[2].id = broken.trophies[1].id.clone();
        assert!(
            install_list(
                base.path(),
                "gta6",
                &serde_json::to_string(&broken).unwrap()
            )
            .is_err()
        );
        assert!(install_list(base.path(), "other", &newer).is_err());
    }
}
