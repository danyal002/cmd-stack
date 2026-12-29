use crate::{
    Cli,
    args::SearchArgs,
    editor::edit,
    handlers::{
        CommandInputValidator,
        cli_prompter::{
            PromptUserForCommandSelectionError, SearchArgsUserInput, check_search_args_exist,
        },
    },
    outputs::{Output, format_output},
    utils::{format_if_script, none_if_empty},
};
use data::models::InternalCommand;
use inquire::{Confirm, InquireError, Select, Text};
use logic::command::{SearchCommandArgs, SearchCommandError};
use thiserror::Error;

#[derive(Error, Debug)]
pub enum HandleUpdateError {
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
    #[error("Failed to update command: {0}")]
    LogicUpdate(#[from] logic::command::UpdateCommandError),
}

/// Generates a wizard to set the properties of a command
///
/// Arguments:
/// - cur_command: String - The current command text
/// - cur_name: Option<String> - The current name of the command
/// - cur_note: Option<String> - The current note of the command
/// - cur_tag: Option<String> - The current tag of the command
/// - cur_favourite: bool - The current favourite status of the command
pub fn prompt_user_for_command(
    cur_command: InternalCommand,
) -> Result<InternalCommand, InquireError> {
    // Scripts are edited separately, since prompts are limited to a single line
    let command = if cur_command.is_script() {
        cur_command.command
    } else {
        Text::new(&format_output("<bold>Command</bold>:"))
            .with_initial_value(&cur_command.command)
            .with_validator(CommandInputValidator)
            .prompt()?
    };

    let name = Text::new(&format_output(
        "<bold>Name</bold> <italics>(Leave blank to skip)</italics><bold>:</bold>",
    ))
    .with_initial_value(&cur_command.name.unwrap_or_default())
    .prompt()?;

    let tag = Text::new(&format_output(
        "<bold>Tag</bold> <italics>(Leave blank to skip)</italics><bold>:</bold>",
    ))
    .with_initial_value(&cur_command.tag.unwrap_or(String::from("")))
    .prompt()?;

    let note = Text::new(&format_output(
        "<bold>Note</bold> <italics>(Leave blank to skip)</italics><bold>:</bold>",
    ))
    .with_initial_value(&cur_command.note.unwrap_or(String::from("")))
    .prompt()?;

    let favourite = Select::new(&format_output("<bold>Favourite:</bold>"), vec!["Yes", "No"])
        .with_starting_cursor(if cur_command.favourite { 0 } else { 1 })
        .prompt()?
        == "Yes";

    Ok(InternalCommand {
        name: none_if_empty(name),
        command,
        tag: none_if_empty(tag),
        note: none_if_empty(note),
        favourite,
    })
}

impl Cli {
    /// UI handler for the update command
    pub fn handle_update_command(&self, args: SearchArgs) -> Result<(), HandleUpdateError> {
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
            return Err(HandleUpdateError::NoCommandFound);
        }

        let mut user_selection = self.prompt_user_for_command_selection(search_results)?;

        // Get the new command properties from the user
        Output::UpdateCommandSectionTitle.print();
        if user_selection.internal_command.is_script() {
            let mut script = self.edit_script(&user_selection.internal_command.command)?;
            if self.logic.config.format_on_save {
                script = format_if_script(script);
            }
            user_selection.internal_command.command = script;
        }
        let new_internal_command = prompt_user_for_command(user_selection.internal_command)?;

        Ok(self
            .logic
            .update_command(user_selection.id, new_internal_command)?)
    }

    /// Opens the script in the user's editor, until it has valid parameters
    fn edit_script(&self, script: &str) -> Result<String, HandleUpdateError> {
        let mut script = edit(script)?;
        while let Err(reason) = self.logic.parse_parameters(&script) {
            println!("The script has an invalid parameter: {reason}");
            if !Confirm::new("Edit the script again?")
                .with_default(true)
                .prompt()?
            {
                return Err(HandleUpdateError::LogicUpdate(reason.into()));
            }
            script = edit(&script)?;
        }
        Ok(script)
    }
}
