//! Keeps changes which were not saved when the app stopped
//!
//! The app asks before it quits, but macOS can also stop it without doing so, ex. from the Dock.

use std::{
    collections::HashMap,
    fs, io,
    path::{Path, PathBuf},
};

const FILE_NAME: &str = "unsaved.json";

/// The text of commands, by their ID
pub type UnsavedChanges = HashMap<i64, String>;

/// Saves the changes until the app is started again
pub fn save_unsaved_changes(changes: &UnsavedChanges) -> io::Result<()> {
    save_in(&directory()?, changes)
}

/// Returns the changes from when the app stopped, and deletes them
pub fn take_unsaved_changes() -> io::Result<UnsavedChanges> {
    take_from(&directory()?)
}

fn directory() -> io::Result<PathBuf> {
    dirs::config_dir()
        .map(|dir| dir.join("cmdstack"))
        .ok_or_else(|| io::Error::from(io::ErrorKind::NotFound))
}

fn save_in(dir: &Path, changes: &UnsavedChanges) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    fs::write(dir.join(FILE_NAME), serde_json::to_string(changes)?)
}

fn take_from(dir: &Path) -> io::Result<UnsavedChanges> {
    let path = dir.join(FILE_NAME);
    let contents = match fs::read_to_string(&path) {
        Ok(contents) => contents,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(HashMap::new()),
        Err(e) => return Err(e),
    };
    let changes = serde_json::from_str(&contents)?;
    fs::remove_file(path)?;
    Ok(changes)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn test_changes_are_returned_once() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("cmdstack");
        assert!(take_from(&path).unwrap().is_empty());

        let changes = HashMap::from([(1, "echo é\n?{a}".to_string()), (20, String::new())]);
        save_in(&path, &changes).unwrap();
        assert_eq!(take_from(&path).unwrap(), changes);
        assert!(take_from(&path).unwrap().is_empty());
    }
}
