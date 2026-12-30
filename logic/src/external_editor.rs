//! Editing scripts in another app
//!
//! The script is written to a file which the user edits in their favourite editor. Each time they
//! save it, the new text can be read using the session.

use crate::script::{PID_FILE, create_dir, export_file_name};
use serde::Serialize;
use std::{
    fs, io,
    path::{Path, PathBuf},
    process::Command,
    time::Duration,
};
use tempfile::TempDir;

/// The names of apps, and of the programs that open them from a terminal
const EDITORS: [(&str, &str); 19] = [
    ("Visual Studio Code", "code"),
    ("Cursor", "cursor"),
    ("Zed", "zed"),
    ("Sublime Text", "subl"),
    ("Windsurf", "windsurf"),
    ("VSCodium", "codium"),
    ("Nova", "nova"),
    ("BBEdit", "bbedit"),
    ("CotEditor", "cot"),
    ("TextMate", "mate"),
    ("MacVim", "mvim"),
    ("Emacs", "emacs"),
    ("IntelliJ IDEA", "idea"),
    ("IntelliJ IDEA CE", "idea"),
    ("PyCharm", "pycharm"),
    ("PyCharm CE", "pycharm"),
    ("WebStorm", "webstorm"),
    ("RustRover", "rustrover"),
    ("TextEdit", "textedit"),
];

/// Editors can replace or empty the file before writing to it, so wait until they are done
const SETTLE_TIME: Duration = Duration::from_millis(200);

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct EditorApp {
    pub name: String,
    pub path: PathBuf,
    /// Whether this is also the editor of git
    pub is_git_editor: bool,
}

impl EditorApp {
    pub fn from_path(path: PathBuf) -> EditorApp {
        let name = path.file_stem().unwrap_or_default().to_string_lossy();
        EditorApp {
            name: name.into_owned(),
            path,
            is_git_editor: false,
        }
    }
}

/// Returns the known editors which are installed
pub fn installed_editors() -> Vec<EditorApp> {
    let mut app_dirs = vec![PathBuf::from("/Applications")];
    let mut git_configs = Vec::new();
    if let Some(home) = dirs::home_dir() {
        app_dirs.push(home.join("Applications"));
        git_configs = vec![home.join(".gitconfig"), home.join(".config/git/config")];
    }
    app_dirs.push(PathBuf::from("/System/Applications"));

    // Running git instead would ask the user to install it if it is missing
    let git_editor = git_configs
        .iter()
        .filter_map(|path| fs::read_to_string(path).ok())
        .find_map(|config| git_editor(&config));
    installed_editors_in(&app_dirs, git_editor.as_deref())
}

fn installed_editors_in(app_dirs: &[PathBuf], git_editor: Option<&str>) -> Vec<EditorApp> {
    EDITORS
        .iter()
        .filter_map(|(name, program)| {
            let path = app_dirs
                .iter()
                .map(|dir| dir.join(format!("{name}.app")))
                .find(|path| path.is_dir())?;
            Some(EditorApp {
                is_git_editor: git_editor == Some(program),
                ..EditorApp::from_path(path)
            })
        })
        .collect()
}

/// Returns the program in `core.editor`, without its directory and arguments
fn git_editor(config: &str) -> Option<String> {
    let mut is_core = false;
    let mut editor = None;
    for line in config.lines().map(str::trim) {
        if line.starts_with('[') {
            is_core = line.eq_ignore_ascii_case("[core]");
        } else if let Some((key, value)) = line.split_once('=')
            && is_core
            && key.trim().eq_ignore_ascii_case("editor")
        {
            let program = value.trim().trim_matches('"').split_whitespace().next()?;
            editor = Some(program.rsplit('/').next()?.to_string());
        }
    }
    editor
}

/// A script which is being edited in another app. The file is deleted when this is dropped
pub struct EditSession {
    path: PathBuf,
    /// The text that the frontend knows about
    last_text: String,
    _dir: TempDir,
}

impl EditSession {
    pub fn new(script: &str, name: Option<&str>) -> io::Result<EditSession> {
        let dir = create_dir()?;
        // Prevents this from being deleted as a leftover while the app is running
        fs::write(dir.path().join(PID_FILE), std::process::id().to_string())?;

        let session = EditSession {
            path: dir.path().join(export_file_name(script, name)),
            last_text: normalize(script),
            _dir: dir,
        };
        fs::write(&session.path, format!("{script}\n"))?;
        Ok(session)
    }

    /// Replaces the text, unless it is already the same
    pub fn update(&mut self, script: &str) -> io::Result<()> {
        self.last_text = normalize(script);
        if fs::read_to_string(&self.path).is_ok_and(|text| normalize(&text) == normalize(script)) {
            return Ok(());
        }
        fs::write(&self.path, format!("{script}\n"))
    }

    /// Returns None if the file is being written to
    pub fn read(&mut self) -> io::Result<Option<String>> {
        let modified = match fs::metadata(&self.path) {
            Ok(metadata) => metadata.modified()?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e),
        };
        if modified.elapsed().is_ok_and(|age| age < SETTLE_TIME) {
            return Ok(None);
        }
        self.last_text = normalize(&fs::read_to_string(&self.path)?);
        Ok(Some(self.last_text.clone()))
    }

    /// Returns the text of the file if it was changed since it was read
    pub fn unread_text(&self) -> Option<String> {
        let text = normalize(&fs::read_to_string(&self.path).ok()?);
        (text != self.last_text).then_some(text)
    }

    pub fn path(&self) -> &Path {
        &self.path
    }
}

pub fn open_file(editor: &Path, path: &Path) -> io::Result<()> {
    let output = Command::new("open")
        .arg("-a")
        .args([editor, path])
        .output()?;
    if !output.status.success() {
        let error = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(io::Error::other(error));
    }
    Ok(())
}

/// Most editors add a line break to the end of the file
pub fn normalize(text: &str) -> String {
    text.replace("\r\n", "\n")
        .trim_end_matches('\n')
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread::sleep;

    #[test]
    fn test_git_editor() {
        for (config, expected) in [
            (
                "[user]\n\teditor = no\n[core]\n\teditor = code --wait\n",
                Some("code"),
            ),
            ("[core]\neditor=\"/usr/local/bin/subl -n -w\"", Some("subl")),
            ("[core]\n\tpager = less\n[alias]\n\teditor = x", None),
            ("[core]\n\teditor =", None),
            ("", None),
        ] {
            assert_eq!(git_editor(config).as_deref(), expected, "{config}");
        }
    }

    #[test]
    fn test_installed_editors() {
        let dir = TempDir::new().unwrap();
        for app in ["TextEdit.app", "Zed.app", "Other.app"] {
            fs::create_dir(dir.path().join(app)).unwrap();
        }
        let editors = installed_editors_in(&[dir.path().to_path_buf()], Some("zed"));
        let editors: Vec<_> = editors
            .iter()
            .map(|e| (e.name.as_str(), e.is_git_editor))
            .collect();
        assert_eq!(editors, [("Zed", true), ("TextEdit", false)]);
    }

    #[test]
    fn test_edit_session() {
        let read = |session: &mut EditSession| {
            sleep(SETTLE_TIME + Duration::from_millis(50));
            session.read().unwrap()
        };
        let mut session = EditSession::new("echo ?{x=1}\npwd", Some("My script")).unwrap();
        assert!(session.path.ends_with("my-script.sh"));
        assert_eq!(read(&mut session).as_deref(), Some("echo ?{x=1}\npwd"));

        // The file may be incomplete just after it changes
        fs::write(&session.path, "").unwrap();
        assert_eq!(session.read().unwrap(), None);
        fs::write(&session.path, "ls\r\npwd\r\n\r\n").unwrap();
        assert_eq!(read(&mut session).as_deref(), Some("ls\npwd"));

        // Some editors replace the file
        let new_path = session.path.with_extension("tmp");
        fs::write(&new_path, "new\n").unwrap();
        fs::remove_file(&session.path).unwrap();
        assert_eq!(session.read().unwrap(), None);
        fs::rename(&new_path, &session.path).unwrap();
        assert_eq!(read(&mut session).as_deref(), Some("new"));

        assert_eq!(session.unread_text(), None);
        fs::write(&session.path, "unread\n").unwrap();
        assert_eq!(session.unread_text().as_deref(), Some("unread"));

        session.update("updated").unwrap();
        assert_eq!(session.unread_text(), None);
        assert_eq!(read(&mut session).as_deref(), Some("updated"));

        let dir = session.path.parent().unwrap().to_path_buf();
        drop(session);
        assert!(!dir.exists());
    }
}
