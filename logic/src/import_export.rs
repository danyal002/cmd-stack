use data::{
    dal::{InsertCommandError, SelectAllCommandsError},
    legacy_parameters::{NamedParameters, convert_parameters},
    models::InternalCommand,
};
use serde::{Deserialize, Serialize};
use serde_json;
use std::{
    fs::{self},
    path::Path,
};
use thiserror::Error;

use crate::{Logic, command::normalize};

#[derive(Debug, Serialize, Deserialize)]
struct ImportExportFormat {
    #[serde(default = "first_version")]
    version: u32,
    commands: Vec<InternalCommand>,
}

/// Has to be increased if older versions of the app cannot use the exported commands
const FORMAT_VERSION: u32 = 2;

/// Exports did not include a version when parameters used the syntax `@{}`
fn first_version() -> u32 {
    1
}

#[derive(Error, Debug)]
pub enum ExportError {
    #[error("Failed to serialize commands: {0}")]
    Deserialize(#[from] serde_json::Error),
    #[error("Failed to write commands to file: {0}")]
    Write(String),
    #[error("Failed to fetch commands from the database: {0}")]
    Database(#[from] SelectAllCommandsError),
}

#[derive(Error, Debug)]
pub enum ImportError {
    #[error("Failed to deserialize commands: {0}")]
    Serialize(#[from] serde_json::Error),
    #[error("Failed to read commands from file: {0}")]
    Read(String),
    #[error("This file was exported by a newer version of CmdStack")]
    NewerVersion,
    #[error("Failed to insert commands to the database: {0}")]
    Database(#[from] InsertCommandError),
}

impl Logic {
    #[tokio::main]
    /// Handle the export request by writing all data in the database to the requested JSON file
    pub async fn create_export_json(&self, export_file_path: &Path) -> Result<(), ExportError> {
        let commands = self.dal.get_all_commands(false, false).await?;
        let export_data = ImportExportFormat {
            version: FORMAT_VERSION,
            commands: commands
                .into_iter()
                .map(|command| command.internal_command)
                .collect(),
        };
        let json_string = serde_json::to_string(&export_data)?;
        fs::write(export_file_path, json_string).map_err(|e| ExportError::Write(e.to_string()))?;

        Ok(())
    }

    #[tokio::main]
    /// Handle the import request by importing all data in the given JSON file
    pub async fn import_data(&self, import_file_path: &Path) -> Result<u64, ImportError> {
        let json_string =
            fs::read_to_string(import_file_path).map_err(|e| ImportError::Read(e.to_string()))?;
        let mut import_data: ImportExportFormat = serde_json::from_str(&json_string)?;
        if import_data.version > FORMAT_VERSION {
            return Err(ImportError::NewerVersion);
        }
        if import_data.version == first_version() {
            for command in &mut import_data.commands {
                command.command =
                    convert_parameters(&command.command, NamedParameters::Unsupported);
            }
        }
        import_data.commands.iter_mut().for_each(normalize);
        import_data.commands.retain(|c| !c.command.is_empty());

        let num_commands = self
            .dal
            .insert_mulitple_commands(import_data.commands)
            .await?;

        Ok(num_commands)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::command::SearchCommandArgs;
    use data::dal::sqlite_dal::SqliteDal;
    use std::path::PathBuf;
    use tempfile::TempDir;

    fn sample_stacks() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../sample_stacks")
    }

    /// The returned directory must be kept for as long as the database is used
    fn empty_stack() -> (Logic, TempDir) {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("test.sqlite");
        let dal = SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap();
        (Logic::new(dal).unwrap(), dir)
    }

    #[test]
    fn test_sample_stacks_are_valid() {
        let files: Vec<_> = fs::read_dir(sample_stacks())
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .collect();
        assert!(!files.is_empty());

        for file in files {
            let (logic, dir) = empty_stack();
            let count = logic.import_data(&file).unwrap();
            let commands = logic.list_commands(false, false).unwrap();
            assert_eq!(commands.len() as u64, count);

            for command in &commands {
                let command = &command.internal_command.command;
                let parsed = logic.parse_parameters(command);
                assert!(parsed.is_ok(), "{}: {command}", file.display());
            }

            // Exporting gives back what was imported
            let export = dir.path().join("export.json");
            logic.create_export_json(&export).unwrap();
            let read = |path| -> ImportExportFormat {
                serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
            };
            assert_eq!(read(&export).commands, read(&file).commands);
        }
    }

    #[test]
    fn test_search_popular_tools() {
        let (logic, _dir) = empty_stack();
        logic
            .import_data(&sample_stacks().join("popular_tools.json"))
            .unwrap();

        for (search, expected) in [
            ("logs docker", "docker logs"),
            ("kubeclt logs", "kubectl logs"),
            ("listening", "lsof"),
            ("gif", "ffmpeg"),
            ("HEAD@{1}", "git diff"),
        ] {
            let results = logic
                .search_command(SearchCommandArgs {
                    command: Some(search.to_string()),
                    tag: None,
                    order_by_recently_used: false,
                    favourites_only: false,
                })
                .unwrap();
            let best = &results.first().expect(search).internal_command.command;
            assert!(best.starts_with(expected), "{search}: {best}");
        }
    }

    #[test]
    fn test_versions() {
        let command =
            r#"{"command":"echo `@{1}` @{int} ?{a}","tag":null,"note":null,"favourite":false}"#;
        for (version, expected) in [
            ("", Some("echo @{1} ?{@int} `?{a}`")),
            (r#""version":2,"#, Some("echo `@{1}` @{int} ?{a}")),
            (r#""version":99,"#, None),
        ] {
            let (logic, dir) = empty_stack();
            let path = dir.path().join("stack.json");
            fs::write(&path, format!(r#"{{{version}"commands":[{command}]}}"#)).unwrap();
            assert_eq!(logic.import_data(&path).is_ok(), expected.is_some());

            // Exporting and importing again does not change it
            logic.create_export_json(&path).unwrap();
            let _ = logic.import_data(&path);
            for command in logic.list_commands(false, false).unwrap() {
                assert_eq!(Some(command.internal_command.command.as_str()), expected);
            }
        }
    }

    #[test]
    fn test_blank_commands_are_not_imported() {
        let (logic, dir) = empty_stack();
        let import = dir.path().join("import.json");
        let json = r#"{"commands":[
            {"command":" \n ","tag":null,"note":null,"favourite":false},
            {"command":"pwd","tag":null,"note":null,"favourite":false}
        ]}"#;
        fs::write(&import, json).unwrap();

        assert_eq!(logic.import_data(&import).unwrap(), 1);
    }

    #[test]
    fn test_names_are_exported() {
        let (logic, dir) = empty_stack();
        let import = dir.path().join("import.json");
        // The second command is in the format used before names were added
        let json = r#"{"commands":[
            {"name":"List","command":"ls","tag":null,"note":null,"favourite":false},
            {"command":"pwd","tag":null,"note":null,"favourite":false}
        ]}"#;
        fs::write(&import, json).unwrap();
        logic.import_data(&import).unwrap();

        let export = dir.path().join("export.json");
        logic.create_export_json(&export).unwrap();
        let exported: ImportExportFormat =
            serde_json::from_str(&fs::read_to_string(export).unwrap()).unwrap();
        let names: Vec<_> = exported
            .commands
            .iter()
            .map(|c| c.name.as_deref())
            .collect();
        assert_eq!(names, [Some("List"), None]);
    }
}
