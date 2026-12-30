use data::dal::{InsertCommandError, SelectAllCommandsError};
use data::models::{Command, InternalCommand};
use thiserror::Error;

use crate::parameters::{
    ParameterError,
    named::Definitions,
    parser::{FilledCommand, SerializableParameter},
    tokenizer::{Token, tokenize},
};
use crate::{Logic, search::search};

#[derive(Error, Debug)]
pub enum AddCommandError {
    #[error("Empty user input")]
    EmptyInput,
    #[error("Failed to add command: {0}")]
    Database(#[from] InsertCommandError),
    #[error("Failed to validate parameters: {0}")]
    Parameter(#[from] ParameterError),
}

#[derive(Error, Debug)]
pub enum UpdateCommandError {
    #[error("Empty user input")]
    EmptyInput,
    #[error("Failed to update command: {0}")]
    Database(#[from] data::dal::UpdateCommandError),
    #[error("Failed to validate parameters: {0}")]
    Parameter(#[from] ParameterError),
}

#[derive(Error, Debug)]
pub enum SearchCommandError {
    #[error("Failed to select commands: {0}")]
    Database(#[from] SelectAllCommandsError),
}

#[derive(Error, Debug)]
pub enum ListCommandError {
    #[error("Failed to list commands: {0}")]
    Database(#[from] SelectAllCommandsError),
}

#[derive(Error, Debug)]
pub enum DeleteCommandError {
    #[error("Failed to delete command: {0}")]
    Database(#[from] data::dal::DeleteCommandError),
}

#[derive(Debug)]
pub struct SearchCommandArgs {
    /// Matched against the name, command, tag and note
    pub command: Option<String>,
    /// Matched against the tag only
    pub tag: Option<String>,
    /// Order by most recent use instead of relevance
    pub order_by_recently_used: bool,
    pub favourites_only: bool,
}

/// Ensures that the name is on a single line, and is None if it is blank. Also removes the
/// blank lines around the command, which would otherwise be typed into the terminal.
pub(crate) fn normalize(command: &mut InternalCommand) {
    command.command = trim_blank_lines(&command.command).to_string();

    let name = command.name.take().unwrap_or_default();
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    command.name = Some(name).filter(|n| !n.is_empty());
}

/// Keeps the whitespace at the start of the first line, since it can be significant
fn trim_blank_lines(text: &str) -> &str {
    if text.trim().is_empty() {
        return "";
    }
    let content_start = text.len() - text.trim_start().len();
    let content_end = text.trim_end().len();
    let start = text[..content_start].rfind('\n').map_or(0, |i| i + 1);
    let end = text[content_end..]
        .find('\n')
        .map_or(text.len(), |i| content_end + i);
    text[start..end].trim_end_matches('\r')
}

impl Logic {
    #[tokio::main]
    /// Handles the addition of a command and returns its ID
    pub async fn add_command(&self, mut command: InternalCommand) -> Result<i64, AddCommandError> {
        if command.command.trim().is_empty() {
            return Err(AddCommandError::EmptyInput);
        }

        self.parse_parameters(&command.command)?;

        normalize(&mut command);
        Ok(self.dal.insert_command(command).await?)
    }

    #[tokio::main]
    /// Handles the search for a command
    pub async fn search_command(
        &self,
        params: SearchCommandArgs,
    ) -> Result<Vec<Command>, SearchCommandError> {
        // Get all commands from the database
        let commands = self
            .dal
            .get_all_commands(params.order_by_recently_used, params.favourites_only)
            .await?;

        Ok(search(
            commands,
            params.command.as_deref(),
            params.tag.as_deref(),
            params.order_by_recently_used,
        ))
    }

    #[tokio::main]
    /// Handles the listing of all commands
    pub async fn list_commands(
        &self,
        order_by_use: bool,
        favourite: bool,
    ) -> Result<Vec<Command>, ListCommandError> {
        // Get all commands from the database
        let commands = self.dal.get_all_commands(order_by_use, favourite).await?;

        Ok(commands)
    }

    #[tokio::main]
    /// Handles the updating of the last used property of a command
    pub async fn update_command_last_used_prop(
        &self,
        command_id: i64,
    ) -> Result<(), UpdateCommandError> {
        self.dal
            .update_command_last_used_property(command_id)
            .await?;
        Ok(())
    }

    #[tokio::main]
    /// Handles the updating of a command
    pub async fn update_command(
        &self,
        command_id: i64,
        mut new_command_props: InternalCommand,
    ) -> Result<(), UpdateCommandError> {
        if new_command_props.command.trim().is_empty() {
            return Err(UpdateCommandError::EmptyInput);
        }

        self.parse_parameters(&new_command_props.command)?;

        normalize(&mut new_command_props);
        self.dal
            .update_command(command_id, new_command_props)
            .await?;

        Ok(())
    }

    #[tokio::main]
    /// Handles deleting a command, and returns it so that it can be restored
    pub async fn delete_command(&self, command_id: i64) -> Result<Command, DeleteCommandError> {
        Ok(self.dal.delete_command(command_id).await?)
    }

    #[tokio::main]
    /// Handles restoring a deleted command, exactly as it was
    pub async fn restore_command(&self, command: Command) -> Result<(), AddCommandError> {
        Ok(self.dal.restore_command(command).await?)
    }

    /// Handles the generation of parameters for a command
    pub fn generate_parameters(
        &self,
        command: String,
        blank_param_values: Vec<String>,
    ) -> Result<(String, Vec<String>), ParameterError> {
        let command = self.parse_parameters(&command)?;
        self.populate_parameters(&command, blank_param_values, None)
    }

    /// Handles the replacement of parameters for a command
    ///
    /// Named parameters have a single value, regardless of how often they are used
    pub fn replace_parameters(
        &self,
        command: String,
        param_values: Vec<String>,
    ) -> Result<FilledCommand, ParameterError> {
        self.parse_parameters(&command)?.fill(&param_values)
    }

    /// Numbers the parameters that the user fills in, so they can be located in the command
    ///
    /// ex. 'git commit \"?{} ?{wip}\"' becomes 'git commit \"?{1} ?{2: wip}\"'.
    /// Named parameters are not numbered since they can be located by their name.
    pub fn index_parameters_for_display(&self, command: &str) -> (Vec<String>, Vec<String>) {
        let mut indexed_params = Vec::new();
        let mut other_strs = Vec::new();
        let mut text = String::new();
        let mut param_num = 0;

        let tokens = tokenize(command);
        let definitions = Definitions::new(&tokens);

        for token in tokens {
            let param = match token {
                Token::Text(s) => {
                    text.push_str(s);
                    continue;
                }
                // Keep the backticks so that it is not mistaken for a numbered parameter
                Token::Escaped(s) => {
                    text.push_str(&format!("`{s}`"));
                    continue;
                }
                Token::Parameter(s) => s,
            };

            let (name, unnamed_param) = definitions.resolve(param);
            let indexed_param = match (name, self.parse_parameter(unnamed_param)) {
                (Some(_), Ok(p)) if p.is_user_provided() => param.to_string(),
                (None, Ok(SerializableParameter::Blank)) => {
                    param_num += 1;
                    format!("?{{{param_num}}}")
                }
                (None, Ok(SerializableParameter::Default(p))) => {
                    param_num += 1;
                    format!("?{{{param_num}: {}}}", p.value)
                }
                (None, Ok(SerializableParameter::Choice(p))) => {
                    param_num += 1;
                    format!("?{{{param_num}: {}}}", p.options.join(" | "))
                }
                // Everything else is displayed as is
                _ => {
                    text.push_str(param);
                    continue;
                }
            };
            indexed_params.push(indexed_param);
            other_strs.push(std::mem::take(&mut text));
        }
        other_strs.push(text);

        (other_strs, indexed_params)
    }
}

#[cfg(test)]
mod tests {
    use std::{thread, time::Duration};

    use data::dal::sqlite_dal::SqliteDal;
    use tempfile::TempDir;

    use super::*;

    #[test]
    fn test_handle_add_command_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "test_command".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);
        assert!(commands.first().unwrap().internal_command == command);
    }

    #[test]
    fn test_handle_invalid_command() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let mut invalid_command = InternalCommand {
            name: None,
            command: "?{@int[5,1]}".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(invalid_command.clone());
        assert!(result.is_err());

        // Now a valid command
        invalid_command.command = "asdf".to_string();

        let result = logic.add_command(invalid_command.clone());
        assert!(result.is_ok());

        // Now an invalid command
        invalid_command.command = "?{@uuid[3,4]}".to_string();

        let list_commands_result = logic.list_commands(false, false);
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);

        let result = logic.update_command(commands[0].id, invalid_command.clone());
        assert!(result.is_err());

        // Now a valid command
        invalid_command.command = "?{@int}".to_string();

        let result = logic.update_command(commands[0].id, invalid_command.clone());
        assert!(result.is_ok());
    }

    #[test]
    fn test_handle_update_command_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "test_command".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);
        assert!(commands.first().unwrap().internal_command == command);

        let new_command = InternalCommand {
            name: Some("New name".to_string()),
            command: "new_test_command".to_string(),
            tag: Some("green".to_string()),
            note: Some("new note".to_string()),
            favourite: true,
        };

        let update_command_result =
            logic.update_command(commands.first().unwrap().id, new_command.clone());
        assert!(update_command_result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);

        assert!(commands.first().unwrap().internal_command == new_command);
    }

    #[test]
    fn test_handle_search_command_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "abcd".to_string(),
            tag: Some("green".to_string()),
            note: None,
            favourite: false,
        };
        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let command = InternalCommand {
            name: None,
            command: "abce".to_string(),
            tag: Some("greet".to_string()),
            note: None,
            favourite: false,
        };
        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        // search by tag starts with gree
        let search_command_result = logic.search_command(SearchCommandArgs {
            command: None,
            tag: Some("gree".to_string()),
            order_by_recently_used: false,
            favourites_only: false,
        });
        assert!(search_command_result.is_ok());
        let commands = search_command_result.unwrap();
        assert!(commands.len() == 2);

        // search by tag starts with green
        let search_command_result = logic.search_command(SearchCommandArgs {
            command: None,
            tag: Some("green".to_string()),
            order_by_recently_used: false,
            favourites_only: false,
        });
        assert!(search_command_result.is_ok());
        let commands = search_command_result.unwrap();
        assert!(commands.len() == 1);

        // search by command starts with abc
        let search_command_result = logic.search_command(SearchCommandArgs {
            command: Some("abc".to_string()),
            tag: None,
            order_by_recently_used: false,
            favourites_only: false,
        });
        assert!(search_command_result.is_ok());
        let commands = search_command_result.unwrap();
        assert!(commands.len() == 2);

        // search by command starts with abcd
        let search_command_result = logic.search_command(SearchCommandArgs {
            command: Some("abcd".to_string()),
            tag: None,
            order_by_recently_used: false,
            favourites_only: false,
        });
        assert!(search_command_result.is_ok());
        let commands = search_command_result.unwrap();
        assert!(commands.len() == 1);

        // No filter should return all commands
        let search_command_result = logic.search_command(SearchCommandArgs {
            command: None,
            tag: None,
            order_by_recently_used: false,
            favourites_only: false,
        });
        assert!(search_command_result.is_ok());
        let commands = search_command_result.unwrap();
        assert!(commands.len() == 2);
    }

    #[test]
    fn test_handle_delete_command_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "test_command".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);
        let command_id = commands.first().unwrap().id;

        let delete_command_result = logic.delete_command(command_id);
        assert!(delete_command_result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.is_empty());

        // delete can be called multiple times
        let delete_command_result = logic.delete_command(command_id);
        assert!(delete_command_result.is_err());
    }

    #[test]
    fn test_handle_update_command_last_used_prop_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "test_command".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);
        let command_id = commands.first().unwrap().id;
        let last_used = commands.first().unwrap().last_used;

        // a second gone past so the timestamp will update
        thread::sleep(Duration::from_millis(1000));

        let update_last_used_result = logic.update_command_last_used_prop(command_id);
        assert!(update_last_used_result.is_ok());

        // Verify that the last used property has been updated
        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);

        // last_used has been updated
        assert!(commands.first().unwrap().last_used > last_used);
    }

    #[test]
    fn test_handle_generate_param_success() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let command = InternalCommand {
            name: None,
            command: "echo ?{@int}".to_string(),
            tag: None,
            note: None,
            favourite: false,
        };

        let result = logic.add_command(command.clone());
        assert!(result.is_ok());

        let list_commands_result = logic.list_commands(false, false);
        assert!(list_commands_result.is_ok());
        let commands = list_commands_result.unwrap();
        assert!(commands.len() == 1);

        let generated_param_result = logic.generate_parameters(
            commands.first().unwrap().internal_command.command.clone(),
            Vec::new(),
        );
        assert!(generated_param_result.is_ok());
        let (generated_param, generated_parameters) = generated_param_result.unwrap();
        assert_ne!(generated_param, "echo ?{@int}");
        assert_eq!(generated_parameters.len(), 1);
    }

    #[test]
    fn test_replace_parameters() {
        let tmp_dir_result = TempDir::new();
        assert!(tmp_dir_result.is_ok());

        let path = tmp_dir_result
            .unwrap()
            .path()
            .to_string_lossy()
            .into_owned();
        let dal = SqliteDal::new_with_custom_path(path);
        assert!(dal.is_ok());
        let logic = Logic::new(dal.unwrap()).unwrap();

        let ret = logic.replace_parameters("echo ?{} ?{@int}".to_string(), vec!["a".to_string()]);
        assert!(ret.is_err());

        let ret = logic.replace_parameters(
            "echo ?{} ?{@int}".to_string(),
            vec!["a".to_string(), "b".to_string()],
        );
        assert!(ret.is_ok());
        assert_eq!("echo a b", ret.unwrap().command);
    }

    #[test]
    fn test_default_parameters() {
        let tmp_dir = TempDir::new().unwrap();
        let path = tmp_dir.path().join("test.sqlite");
        let dal = SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap();
        let logic = Logic::new(dal).unwrap();
        let command = "ssh ?{} -p ?{22} -l ?{root}".to_string();

        // Empty and missing values use the default
        let values = vec!["host".to_string(), "".to_string()];
        let (generated, params) = logic.generate_parameters(command.clone(), values).unwrap();
        assert_eq!(generated, "ssh host -p 22 -l root");
        assert_eq!(params, vec!["host", "22", "root"]);

        // Provided values override the default
        let values = vec!["host".to_string(), "2222".to_string(), "me".to_string()];
        let (generated, _) = logic.generate_parameters(command.clone(), values).unwrap();
        assert_eq!(generated, "ssh host -p 2222 -l me");

        // Blank parameters still need a value
        assert!(logic.generate_parameters(command.clone(), vec![]).is_err());

        let (other_strs, params) = logic.index_parameters_for_display("a ?{} ?{@int} ?{b}");
        assert_eq!(other_strs, vec!["a ", " ?{@int} ", ""]);
        assert_eq!(params, vec!["?{1}", "?{2: b}"]);

        // Escaped parameters are left as is, without the backticks
        let command = "git diff `HEAD?{1}` ?{main}".to_string();
        let (generated, params) = logic.generate_parameters(command.clone(), vec![]).unwrap();
        assert_eq!(generated, "git diff HEAD?{1} main");
        assert_eq!(params, vec!["main"]);
        let replaced = logic.replace_parameters(command.clone(), vec!["dev".to_string()]);
        assert_eq!(replaced.unwrap().command, "git diff HEAD?{1} dev");
        let (other_strs, params) = logic.index_parameters_for_display(&command);
        assert_eq!(other_strs, vec!["git diff `HEAD?{1}` ", ""]);
        assert_eq!(params, vec!["?{1: main}"]);
    }

    #[test]
    fn test_named_parameters() {
        let tmp_dir = TempDir::new().unwrap();
        let path = tmp_dir.path().join("test.sqlite");
        let dal = SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap();
        let logic = Logic::new(dal).unwrap();
        let strings = |values: &[&str]| values.iter().map(|v| v.to_string()).collect::<Vec<_>>();
        let generate = |command: &str, values: &[&str]| {
            logic.generate_parameters(command.to_string(), strings(values))
        };

        // A single value is used everywhere, including before the definition
        let command = "?{app}:?{tag=latest} ?{} ?{app=} ?{tag=latest} ?{tag}";
        let (generated, params) = generate(command, &["web", "", "x"]).unwrap();
        assert_eq!(generated, "web:latest x web latest latest");
        assert_eq!(params, vec!["web", "latest", "x"]);

        let replaced = logic.replace_parameters(command.to_string(), strings(&["a", "b", "c"]));
        assert_eq!(replaced.unwrap().command, "a:b c a b b");

        // Random values are also reused
        let (generated, params) = generate("?{id=@uuid} ?{id} ?{@uuid}", &[]).unwrap();
        assert_eq!(params.len(), 2);
        assert_eq!(generated, format!("{0} {0} {1}", params[0], params[1]));
        assert_ne!(params[0], params[1]);

        // Without a definition, it is a default value
        assert_eq!(generate("?{app}", &[]).unwrap().0, "app");
        assert_eq!(
            generate("`?{app=web}` ?{app}", &[]).unwrap().0,
            "?{app=web} app"
        );

        let choice = "?{env=@choice[dev,prod]} ?{} ?{env}";
        assert_eq!(generate(choice, &["prod", "x"]).unwrap().0, "prod x prod");
        assert_eq!(generate(choice, &["other", "x"]).unwrap().0, "dev x dev");

        // Types cannot be confused with names
        assert_eq!(generate("?{int=5} ?{int}", &[]).unwrap().0, "5 5");

        for (invalid, error) in [
            ("?{a=1} ?{a=2}", "`a` is defined more than once"),
            ("?{a=@int[5,1]}", "The minimum (5) is larger"),
        ] {
            let message = generate(invalid, &[]).unwrap_err().to_string();
            assert!(message.starts_with(error), "{invalid}: {message}");
        }

        // Only parameters without a name are numbered
        let (other_strs, params) =
            logic.index_parameters_for_display("?{a=1} ?{} ?{a} ?{id=@uuid} ?{b}");
        assert_eq!(params, vec!["?{a=1}", "?{1}", "?{a}", "?{2: b}"]);
        assert_eq!(other_strs, vec!["", " ", " ", " ?{id=@uuid} ", ""]);
    }

    #[test]
    fn test_restore_deleted_command() {
        let dir = TempDir::new().unwrap();
        let path = dir.path().join("test.sqlite");
        let dal = SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap();
        let logic = Logic::new(dal).unwrap();

        let add = |command: &str| {
            let command = InternalCommand {
                name: Some("Name".to_string()),
                command: command.to_string(),
                tag: Some("a/b".to_string()),
                note: Some("one\ntwo".to_string()),
                favourite: true,
            };
            logic.add_command(command).unwrap()
        };
        let id = add("first");
        let before = logic.list_commands(false, false).unwrap();

        let deleted = logic.delete_command(id).unwrap();
        assert!(logic.list_commands(false, false).unwrap().is_empty());
        // The ID is not used by commands which are added in the meantime
        let other_id = add("second");
        assert_ne!(id, other_id);

        logic.restore_command(deleted.clone()).unwrap();
        logic.delete_command(other_id).unwrap();
        let after = logic.list_commands(false, false).unwrap();
        assert_eq!(format!("{before:?}"), format!("{after:?}"));

        // Restoring twice does not add another one
        assert!(logic.restore_command(deleted).is_err());
        assert_eq!(logic.list_commands(false, false).unwrap().len(), 1);
    }

    #[test]
    fn test_trim_blank_lines() {
        for (text, expected) in [
            ("ls", "ls"),
            ("ls\n", "ls"),
            ("\n  \r\n ls -la \n\t\n\n", " ls -la "),
            ("\n\ncd a\n\n  ls\n\n", "cd a\n\n  ls"),
            ("a\r\nb\r\n", "a\r\nb"),
            ("\n \n", ""),
            ("", ""),
        ] {
            assert_eq!(trim_blank_lines(text), expected, "{text:?}");
        }
    }

    #[test]
    fn test_normalize_name() {
        for (name, expected) in [
            (None, None),
            (Some("  \n"), None),
            (Some(" Deploy\n service "), Some("Deploy service")),
        ] {
            let mut command = InternalCommand {
                name: name.map(str::to_string),
                command: "ls".to_string(),
                tag: None,
                note: None,
                favourite: false,
            };
            normalize(&mut command);
            assert_eq!(command.name.as_deref(), expected);
        }
    }

    #[test]
    fn test_positions_of_filled_values() {
        let logic = Logic::try_default().unwrap();
        let values = vec!["é🚀".to_string(), "".to_string()];
        let filled = logic.replace_parameters("🚀 ?{a=1} ?{} ?{a}!".to_string(), values);
        let filled = filled.unwrap();
        assert_eq!(filled.command, "🚀 é🚀  é🚀!");

        let utf16: Vec<u16> = filled.command.encode_utf16().collect();
        let values: Vec<_> = filled
            .values
            .iter()
            .map(|v| {
                (
                    String::from_utf16(&utf16[v.from..v.to]).unwrap(),
                    v.parameter,
                )
            })
            .collect();
        let expected = [("é🚀", 0), ("", 1), ("é🚀", 0)];
        assert_eq!(values, expected.map(|(text, i)| (text.to_string(), i)));
    }
}
