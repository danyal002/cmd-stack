use crate::{
    Cli,
    args::SearchArgs,
    editor::edit,
    handlers::cli_prompter::{
        CopyTextError, PromptUserForCommandSelectionError, SearchArgsUserInput,
        check_search_args_exist, copy_to_clipboard,
    },
    outputs::spacing,
};
use data::models::is_script;
use inquire::InquireError;
use logic::{
    command::{SearchCommandArgs, SearchCommandError},
    script::{discard_script, prepare_script},
};
use std::{os::unix::process::CommandExt, process::Command};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum HandleSearchError {
    #[error("Failed to get user input: {0}")]
    Inquire(#[from] InquireError),
    #[error("Failed to edit the script: {0}")]
    Edit(#[from] std::io::Error),
    #[error("No command found")]
    NoCommandFound,
    #[error("Failed to search for command: {0}")]
    Search(#[from] SearchCommandError),
    #[error("Failed to select a command: {0}")]
    SelectCommand(#[from] PromptUserForCommandSelectionError),
    #[error("Failed to copy command: {0}")]
    Copy(#[from] CopyTextError),
    #[error("Failed to generate parameters: {0}")]
    LogicParam(#[from] logic::parameters::ParameterError),
    #[error("Failed to update command: {0}")]
    LogicUpdate(#[from] logic::command::UpdateCommandError),
    #[error("Failed to execute command in terminal: {0}")]
    ExecuteCommandInTerminal(String),
}

impl Cli {
    /// UI handler for the search command
    pub fn handle_search_command(&self, args: SearchArgs) -> Result<(), HandleSearchError> {
        // Get the arguments used for search
        let search_user_input = if !check_search_args_exist(&args.command, &args.tag) {
            self.prompt_user_for_search_args()?
        } else {
            SearchArgsUserInput::from(args.clone())
        };
        let search_results = self.logic.search_command(SearchCommandArgs {
            command: search_user_input.command,
            tag: search_user_input.tag,
            order_by_recently_used: args.order_by_recently_used,
            favourites_only: args.favourite,
        })?;
        if search_results.is_empty() {
            return Err(HandleSearchError::NoCommandFound);
        }

        let user_selection = self.prompt_user_for_command_selection(search_results)?;

        let command = self
            .logic
            .parse_parameters(&user_selection.internal_command.command)?;

        let has_blank_params = command.parameters.iter().any(|p| p.kind.is_user_provided());
        let blank_param_values = if has_blank_params {
            self.fill_blank_params(&command.parameters)?
        } else {
            spacing();
            Vec::new()
        };

        let (text_to_copy, _) =
            self.logic
                .populate_parameters(&command, blank_param_values, None)?;

        // Prompt the user to edit the generated command, and for what to do with it
        let (user_edited_cmd, action) = if user_selection.internal_command.is_script() {
            self.prompt_user_for_script_action(text_to_copy)?
        } else {
            let command = self.prompt_user_for_command_edit(&text_to_copy)?;
            (command, self.prompt_user_for_action(&["Copy", "Execute"])?)
        };

        if action == "Execute" {
            let _ = self.logic.update_command_last_used_prop(user_selection.id);
            // Note: using `.exec()` will shutdown our app and execute the command if successful.
            let error = if is_script(&user_edited_cmd) {
                let name = user_selection.internal_command.name.as_deref();
                prepare_script(&user_edited_cmd, name)
                    .map(|launcher| {
                        let error = Command::new(&launcher).exec();
                        discard_script(&launcher);
                        error
                    })
                    .unwrap_or_else(|error| error)
            } else {
                Command::new("sh").args(["-c", &user_edited_cmd]).exec()
            };
            return Err(HandleSearchError::ExecuteCommandInTerminal(
                error.to_string(),
            ));
        } else {
            copy_to_clipboard(user_edited_cmd)?;
        }

        Ok(self
            .logic
            .update_command_last_used_prop(user_selection.id)?)
    }

    /// Displays the script, and allows the user to edit it before choosing an action
    fn prompt_user_for_script_action(
        &self,
        mut script: String,
    ) -> Result<(String, String), HandleSearchError> {
        loop {
            println!("{script}");
            spacing();
            let action = self.prompt_user_for_action(&["Copy", "Execute", "Edit first"])?;
            if action != "Edit first" {
                return Ok((script, action));
            }
            script = edit(&script)?;
        }
    }
}
