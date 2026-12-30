use std::{
    collections::{HashMap, hash_map::Entry},
    io,
    path::PathBuf,
    sync::{Mutex, RwLock},
};

use data::models::{Command, InternalCommand, is_script};
use logic::{
    Logic, LogicInitError,
    command::{
        AddCommandError, DeleteCommandError, ListCommandError, SearchCommandArgs,
        SearchCommandError, UpdateCommandError,
    },
    config::{Config, ConfigReadError, ConfigWriteError, UiDefaultTerminal},
    external_editor::{self, EditSession, EditorApp, installed_editors, open_file},
    format::FormatError,
    parameters::{
        ParameterError,
        analysis::ParameterUsage,
        parser::{FilledCommand, Parameter},
    },
    script::{
        discard_script, export_file_name, export_script, prepare_script, prepare_sourced_script,
        quote,
    },
    unsaved::{UnsavedChanges, save_unsaved_changes, take_unsaved_changes},
};
use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WindowEvent, Wry,
    menu::{Menu, MenuItem, PredefinedMenuItem},
};
use tauri_plugin_dialog::DialogExt;
use thiserror::Error;

const SETTINGS_MENU_ID: &str = "settings";
const QUIT_MENU_ID: &str = "quit";

pub struct Ui {
    logic: RwLock<Logic>,
    /// The scripts which are open in another editor, by the ID of the command
    edit_sessions: Mutex<HashMap<i64, EditSession>>,
    /// The changes in the frontend which are not saved
    unsaved_changes: Mutex<UnsavedChanges>,
}

#[derive(Error, Debug)]
pub enum UiError {
    #[error("Failed to initialize logic")]
    LogicInit(#[from] LogicInitError),
    #[error(transparent)]
    Parse(#[from] ParameterError),
    #[error("Failed to delete command")]
    DeleteCommand(#[from] DeleteCommandError),
    #[error(transparent)]
    AddCommand(#[from] AddCommandError),
    #[error("Failed to list commands")]
    ListCommand(#[from] ListCommandError),
    #[error(transparent)]
    UpdateCommand(#[from] UpdateCommandError),
    #[error("Failed to search command")]
    SearchCommand(#[from] SearchCommandError),
    #[error("Failed to write config")]
    WriteConfig(#[from] ConfigWriteError),
    #[error("Failed to read config")]
    ReadConfig(#[from] ConfigReadError),
    #[error("Failed to obtain lock to complete the required action")]
    Race,
    #[error(transparent)]
    Format(#[from] FormatError),
    #[error("Failed to execute command in terminal: {0}")]
    ExecuteCommand(String),
    #[error("{0}")]
    SaveScript(String),
    #[error("Choose an editor in the settings first")]
    NoEditor,
    #[error("{0}")]
    Editor(io::Error),
    #[error("Failed to read the unsaved changes: {0}")]
    Unsaved(io::Error),
    #[error("Failed to open the website: {0}")]
    OpenWebsite(io::Error),
}

// we must manually implement serde::Serialize (https://github.com/tauri-apps/tauri/discussions/8805)
impl serde::Serialize for UiError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::ser::Serializer,
    {
        serializer.serialize_str(self.to_string().as_ref())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DisplayCommand {
    pub id: i64,
    pub last_used: i64,
    pub name: Option<String>,
    pub command: String,
    pub tag: Option<String>,
    pub note: Option<String>,
    pub favourite: bool,
}

impl From<&Command> for DisplayCommand {
    fn from(c: &Command) -> Self {
        DisplayCommand {
            id: c.id,
            last_used: c.last_used,
            name: c.internal_command.name.clone(),
            command: c.internal_command.command.clone(),
            tag: c.internal_command.tag.clone(),
            note: c.internal_command.note.clone(),
            favourite: c.internal_command.favourite,
        }
    }
}

impl From<DisplayCommand> for Command {
    fn from(c: DisplayCommand) -> Self {
        Command {
            id: c.id,
            last_used: c.last_used,
            internal_command: InternalCommand {
                name: c.name,
                command: c.command,
                tag: c.tag,
                note: c.note,
                favourite: c.favourite,
            },
        }
    }
}

#[tauri::command]
fn list_commands(state: State<Ui>) -> Result<Vec<DisplayCommand>, UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic
            .list_commands(false, false)?
            .iter()
            .map(DisplayCommand::from)
            .collect());
    }
    Err(UiError::Race)
}

#[tauri::command]
fn add_command(command: InternalCommand, state: State<Ui>) -> Result<i64, UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.add_command(command)?);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn update_command(
    command_id: i64,
    command: InternalCommand,
    state: State<Ui>,
) -> Result<(), UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.update_command(command_id, command)?);
    }
    Err(UiError::Race)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeleteCommand {
    pub id: i64,
}

#[tauri::command]
fn delete_command(command: DeleteCommand, state: State<Ui>) -> Result<DisplayCommand, UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok((&logic.delete_command(command.id)?).into());
    }
    Err(UiError::Race)
}

#[tauri::command]
fn restore_command(command: DisplayCommand, state: State<Ui>) -> Result<(), UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.restore_command(command.into())?);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn parse_parameters(command: String, state: State<Ui>) -> Result<Vec<Parameter>, UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.parse_parameters(&command)?.parameters);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn analyze_parameters(command: String, state: State<Ui>) -> Result<Vec<ParameterUsage>, UiError> {
    if let Ok(logic) = state.logic.read() {
        return Ok(logic.analyze_parameters(&command));
    }
    Err(UiError::Race)
}

#[tauri::command]
fn generate_parameters(
    command: String,
    blank_param_values: Vec<String>,
    state: State<Ui>,
) -> Result<(String, Vec<String>), UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.generate_parameters(command, blank_param_values)?);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn replace_parameters(
    command: String,
    param_values: Vec<String>,
    state: State<Ui>,
) -> Result<FilledCommand, UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.replace_parameters(command, param_values)?);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn search_commands(search: String, state: State<Ui>) -> Result<Vec<DisplayCommand>, UiError> {
    if let Ok(logic) = state.logic.write() {
        let commands = logic
            .search_command(SearchCommandArgs {
                command: if search.is_empty() {
                    None
                } else {
                    Some(search)
                },
                tag: None,
                order_by_recently_used: false,
                favourites_only: false,
            })?
            .iter()
            .map(DisplayCommand::from)
            .collect();

        return Ok(commands);
    }
    Err(UiError::Race)
}

#[tauri::command]
fn read_config(state: State<Ui>) -> Result<Config, UiError> {
    if let Ok(mut logic) = state.logic.write() {
        logic.config = Config::read()?;
        return Ok(logic.config.clone());
    }
    Err(UiError::Race)
}

#[tauri::command]
fn installed_terminals() -> Vec<UiDefaultTerminal> {
    UiDefaultTerminal::installed()
}

#[tauri::command]
fn write_config(config: Config, state: State<Ui>) -> Result<(), UiError> {
    if let Ok(mut logic) = state.logic.write() {
        logic.config = config;
        return Ok(logic.config.write()?);
    }
    Err(UiError::Race)
}

/// Builds the `osascript` arguments to run a command in the given terminal.
///
/// The command is passed as an argument to the script, rather than being written into
/// the script itself, so that it can safely contain quotes and backslashes.
fn terminal_script_args(terminal: &UiDefaultTerminal, command: &str) -> Vec<String> {
    let script: &[&str] = match terminal {
        UiDefaultTerminal::Terminal => &[
            "tell application \"Terminal\"",
            "activate",
            "if (count of windows) is 0 then",
            "do script cmd",
            "else",
            "do script cmd in window 1",
            "end if",
            "end tell",
        ],
        UiDefaultTerminal::Iterm => &[
            "tell application \"iTerm\"",
            "tell current session of current window",
            "write text cmd",
            "end tell",
            "activate",
            "end tell",
        ],
        // Opens a new tab in the current directory, since typing into the focused
        // terminal would send the command to whichever program is running in it
        UiDefaultTerminal::Ghostty => &[
            "tell application \"Ghostty\"",
            "activate",
            "set config to new surface configuration",
            "set initial input of config to cmd & linefeed",
            "if (count of windows) is 0 then",
            "new window with configuration config",
            "else",
            "set dir to working directory of focused terminal of selected tab of front window",
            "if dir is not \"\" then set initial working directory of config to dir",
            "new tab in front window with configuration config",
            "end if",
            "end tell",
        ],
    };

    ["on run argv", "set cmd to item 1 of argv"]
        .iter()
        .chain(script)
        .chain(&["end run"])
        .flat_map(|line| ["-e", *line])
        .chain(["--", command])
        .map(str::to_string)
        .collect()
}

#[derive(Debug, Clone, Copy, Deserialize)]
pub enum Shell {
    /// Scripts run in their own shell, so they cannot affect the user's
    New,
    /// Allows scripts to change the directory and variables of the user's shell
    Current,
}

// Runs off the main thread as we wait for the shell to check the result
#[tauri::command(async)]
fn format_script(script: String) -> Result<String, UiError> {
    Ok(logic::format::format_script(&script)?)
}

// Runs off the main thread as we wait for the AppleScript to finish
#[tauri::command(async)]
fn execute_in_terminal(
    command: String,
    name: Option<String>,
    shell: Shell,
    state: State<Ui>,
) -> Result<(), UiError> {
    let terminal = match state.logic.read() {
        Ok(logic) => logic.config.default_terminal.unwrap_or_default(),
        Err(_) => return Err(UiError::Race),
    };

    if !is_script(&command) {
        return type_in_terminal(&terminal, &command);
    }

    let (path, command) = script_command(&command, name.as_deref(), shell)
        .map_err(|e| UiError::ExecuteCommand(e.to_string()))?;
    type_in_terminal(&terminal, &command).inspect_err(|_| discard_script(&path))
}

/// Writes the script to a file, and returns its path and the command to run it
fn script_command(
    script: &str,
    name: Option<&str>,
    shell: Shell,
) -> std::io::Result<(PathBuf, String)> {
    Ok(match shell {
        Shell::New => {
            let path = prepare_script(script, name)?;
            let command = quote(&path);
            (path, command)
        }
        Shell::Current => {
            let path = prepare_sourced_script(script, name)?;
            let command = format!("source {}", quote(&path));
            (path, command)
        }
    })
}

fn type_in_terminal(terminal: &UiDefaultTerminal, command: &str) -> Result<(), UiError> {
    let output = std::process::Command::new("osascript")
        .args(terminal_script_args(terminal, command))
        .output()
        .map_err(|e| UiError::ExecuteCommand(e.to_string()))?;

    if !output.status.success() {
        let reason = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(UiError::ExecuteCommand(reason));
    }
    Ok(())
}

/// Asks the user where to save a script, and returns the path unless they cancel.
///
/// The dialog is opened here so that the frontend cannot write to other files. This is async so
/// that waiting for the user does not block the main thread.
#[tauri::command]
async fn save_script(
    script: String,
    name: Option<String>,
    window: tauri::Window,
) -> Result<Option<String>, UiError> {
    let file_name = export_file_name(&script, name.as_deref());
    let Some(path) = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(file_name)
        .blocking_save_file()
    else {
        return Ok(None);
    };

    let path = path
        .into_path()
        .map_err(|e| UiError::SaveScript(e.to_string()))?;
    export_script(&path, &script).map_err(|e| UiError::SaveScript(e.to_string()))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
fn list_editors() -> Vec<EditorApp> {
    installed_editors()
}

/// Asks the user for any other app, and returns it unless they cancel
#[tauri::command]
async fn choose_other_editor(window: tauri::Window) -> Option<EditorApp> {
    let path = window
        .dialog()
        .file()
        .set_parent(&window)
        .set_directory("/Applications")
        .add_filter("Apps", &["app"])
        .blocking_pick_file()?;
    Some(EditorApp::from_path(path.into_path().ok()?))
}

/// Opens the text of a command in the user's editor. Returns the text as it will be read later
#[tauri::command]
async fn open_in_editor(
    command_id: i64,
    text: String,
    name: Option<String>,
    state: State<'_, Ui>,
) -> Result<String, UiError> {
    let editor = Config::read()?.default_editor.ok_or(UiError::NoEditor)?;
    let path = {
        let mut sessions = state.edit_sessions.lock().map_err(|_| UiError::Race)?;
        let session = match sessions.entry(command_id) {
            Entry::Occupied(entry) => {
                let session = entry.into_mut();
                session.update(&text).map_err(UiError::Editor)?;
                session
            }
            Entry::Vacant(entry) => {
                entry.insert(EditSession::new(&text, name.as_deref()).map_err(UiError::Editor)?)
            }
        };
        session.path().to_path_buf()
    };
    // This can take a while, so other scripts can be read in the meantime
    open_file(&editor, &path).map_err(UiError::Editor)?;
    Ok(external_editor::normalize(&text))
}

/// Returns the text of a command that is open in the user's editor
#[tauri::command]
async fn read_editor_changes(
    command_id: i64,
    state: State<'_, Ui>,
) -> Result<Option<String>, UiError> {
    let mut sessions = state.edit_sessions.lock().map_err(|_| UiError::Race)?;
    let Some(session) = sessions.get_mut(&command_id) else {
        return Ok(None);
    };
    session.read().map_err(UiError::Editor)
}

/// Lets the backend know about changes which are not saved, so that they are not lost when quitting
#[tauri::command]
fn set_unsaved_changes(changes: UnsavedChanges, state: State<Ui>) -> Result<(), UiError> {
    *state.unsaved_changes.lock().map_err(|_| UiError::Race)? = changes;
    Ok(())
}

/// Returns the changes which were not saved when the app stopped the last time
#[tauri::command]
fn recover_unsaved_changes() -> Result<UnsavedChanges, UiError> {
    take_unsaved_changes().map_err(UiError::Unsaved)
}

/// Quits without saving, which the user agreed to
#[tauri::command]
fn quit(app: AppHandle, state: State<Ui>) -> Result<(), UiError> {
    let lock_error = |_| UiError::Race;
    state.unsaved_changes.lock().map_err(lock_error)?.clear();
    state
        .edit_sessions
        .lock()
        .map_err(|_| UiError::Race)?
        .clear();
    app.exit(0);
    Ok(())
}

/// Returns every change which would be lost by quitting, including those the frontend did not see
fn unsaved_changes(ui: &Ui) -> UnsavedChanges {
    let mut changes = match ui.unsaved_changes.lock() {
        Ok(changes) => changes.clone(),
        Err(_) => UnsavedChanges::new(),
    };
    if let Ok(sessions) = ui.edit_sessions.lock() {
        changes.extend(
            sessions
                .iter()
                .filter_map(|(id, session)| Some((*id, session.unread_text()?))),
        );
    }
    changes
}

/// Returns whether the app can quit immediately. Otherwise, the frontend asks the user
fn can_quit(app: &AppHandle) -> bool {
    let can_quit = unsaved_changes(&app.state::<Ui>()).is_empty();
    if !can_quit {
        let _ = app.emit("quit-requested", ());
    }
    can_quit
}

#[tauri::command]
fn update_times(
    command: String,
    param_values: Vec<String>,
    state: State<Ui>,
) -> Result<Vec<String>, UiError> {
    let logic = state.logic.read().map_err(|_| UiError::Race)?;
    Ok(logic.update_times(&command, param_values)?)
}

#[tauri::command]
fn replace_used_ports(
    command: String,
    param_values: Vec<String>,
    state: State<Ui>,
) -> Result<Vec<String>, UiError> {
    let logic = state.logic.read().map_err(|_| UiError::Race)?;
    Ok(logic.replace_used_ports(&command, param_values)?)
}

#[tauri::command]
fn update_command_last_used(command_id: i64, state: State<Ui>) -> Result<(), UiError> {
    if let Ok(logic) = state.logic.write() {
        return Ok(logic.update_command_last_used_prop(command_id)?);
    }
    Err(UiError::Race)
}

/// The frontend cannot choose the URL, so that it cannot open anything else
#[tauri::command]
fn open_repository() -> Result<(), UiError> {
    std::process::Command::new("open")
        .arg("https://github.com/danyal002/cmd-stack")
        .status()
        .map_err(UiError::OpenWebsite)?;
    Ok(())
}

/// Adds the settings to the default menu, in the usual place for macOS apps
fn create_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    if let Some(app_menu) = menu.items()?.first().and_then(|item| item.as_submenu()) {
        let settings = MenuItem::with_id(
            app,
            SETTINGS_MENU_ID,
            "Settings…",
            true,
            Some("CmdOrCtrl+,"),
        )?;
        // After "About" and its separator
        app_menu.insert_items(&[&settings, &PredefinedMenuItem::separator(app)?], 2)?;

        // The default item quits immediately, without a way to ask about unsaved changes
        app_menu.remove_at(app_menu.items()?.len() - 1)?;
        app_menu.append(&MenuItem::with_id(
            app,
            QUIT_MENU_ID,
            "Quit CmdStack",
            true,
            Some("CmdOrCtrl+Q"),
        )?)?;
    }
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let logic = Logic::try_default()
        .map_err(|e| panic!("Failed to initialize Logic: {}", e))
        .unwrap();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .menu(create_menu)
        .on_menu_event(|app, event| {
            if event.id() == SETTINGS_MENU_ID {
                // The settings are part of the frontend
                let _ = app.emit("open-settings", ());
            } else if event.id() == QUIT_MENU_ID && can_quit(app) {
                app.exit(0);
            }
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && !can_quit(window.app_handle())
            {
                api.prevent_close();
            }
        })
        .manage(Ui {
            logic: logic.into(),
            edit_sessions: Mutex::default(),
            unsaved_changes: Mutex::default(),
        })
        .invoke_handler(tauri::generate_handler![
            list_commands,
            add_command,
            delete_command,
            restore_command,
            generate_parameters,
            replace_parameters,
            parse_parameters,
            analyze_parameters,
            update_command,
            search_commands,
            read_config,
            write_config,
            installed_terminals,
            update_command_last_used,
            execute_in_terminal,
            format_script,
            save_script,
            list_editors,
            choose_other_editor,
            open_in_editor,
            read_editor_changes,
            open_repository,
            set_unsaved_changes,
            recover_unsaved_changes,
            quit,
            update_times,
            replace_used_ports
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                let ui = app.state::<Ui>();
                let changes = unsaved_changes(&ui);
                if !changes.is_empty() {
                    let _ = save_unsaved_changes(&changes);
                }
                // Values are not dropped when the app exits, which would leave the files behind
                if let Ok(mut sessions) = ui.edit_sessions.lock() {
                    sessions.clear();
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_command_is_not_written_into_script() {
        let command = r#"git commit -m "it's \"quoted\"" \ -v"#;

        for terminal in [
            UiDefaultTerminal::Terminal,
            UiDefaultTerminal::Iterm,
            UiDefaultTerminal::Ghostty,
        ] {
            let args = terminal_script_args(&terminal, command);
            let (last, script) = args.split_last().unwrap();
            assert_eq!(last, command);
            assert!(script.iter().all(|line| !line.contains("git")));
        }
    }
}
