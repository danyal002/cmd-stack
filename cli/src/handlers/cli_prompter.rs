use crate::{
    Cli,
    args::SearchArgs,
    outputs::{Output, format_output, spacing},
    utils::{none_if_empty, single_line, summarize_command, truncate_string},
};
use arboard::Clipboard;
use data::models::Command;
use inquire::{InquireError, Select, Text};
use itertools::interleave;
use logic::parameters::parser::{Parameter, SerializableParameter};
use prettytable::{Cell, Row, Table, format};
use termion::terminal_size;
use thiserror::Error;

pub struct SearchArgsUserInput {
    pub command: Option<String>,
    pub tag: Option<String>,
}
impl From<SearchArgs> for SearchArgsUserInput {
    fn from(args: SearchArgs) -> Self {
        SearchArgsUserInput {
            command: args.command,
            tag: args.tag,
        }
    }
}

/// Given the user input for `command` and `tag`, determine
/// if the user provided search arguments
///
/// Returns a boolean
pub fn check_search_args_exist(command: &Option<String>, tag: &Option<String>) -> bool {
    command.is_some() || tag.is_some()
}

#[derive(Error, Debug)]
pub enum PromptUserForCommandSelectionError {
    #[error("Cannot select on empty list of commands")]
    NoCommandsProvided,
    #[error("Failed to render: {0}")]
    Inquire(#[from] InquireError),
}

/// Handles the UI interaction to prompt the user for selection
///
/// `commands` must be non-empty
impl Cli {
    /// Generates a wizard to set the properties for command searching
    pub fn prompt_user_for_search_args(&self) -> Result<SearchArgsUserInput, InquireError> {
        spacing();

        let command = Text::new(&format_output(
            "<bold>Search</bold> <italics>(Leave blank for no filter)</italics><bold>:</bold>",
        ))
        .prompt()?;

        let tag = Text::new(&format_output(
            "<bold>Tag</bold> <italics>(Leave blank for no filter)</italics><bold>:</bold>",
        ))
        .prompt()?;

        Ok(SearchArgsUserInput {
            command: none_if_empty(command),
            tag: none_if_empty(tag),
        })
    }

    /// Prompt user to edit the generated command
    pub fn prompt_user_for_command_edit(
        &self,
        initial_value: &str,
    ) -> Result<String, InquireError> {
        Text::new(&format_output(
            "<bold>Edit Command</bold> <italics>(Press enter to continue)</italics><bold>:</bold> ",
        ))
        .with_initial_value(initial_value)
        .prompt()
    }

    /// Prompt user to select an action
    pub fn prompt_user_for_action(&self, actions: &[&str]) -> Result<String, InquireError> {
        Ok(Select::new(
            &format_output("<bold>Select Action:</bold>"),
            actions.to_vec(),
        )
        .prompt()?
        .to_owned())
    }

    pub fn prompt_user_for_command_selection(
        &self,
        commands: Vec<Command>,
    ) -> Result<Command, PromptUserForCommandSelectionError> {
        if commands.is_empty() {
            return Err(PromptUserForCommandSelectionError::NoCommandsProvided);
        }

        let (formatted_commands, columns) = self.format_commands_for_printing(&commands);

        spacing();
        let selected_command = Select::new(
            &format_output(
                &("<bold>Select a command</bold> <italics>".to_owned()
                    + columns
                    + "</italics><bold>:</bold>"),
            ),
            formatted_commands,
        )
        // Only display the command once the user makes a selection
        .with_formatter(&|i| {
            let internal_command = &commands[i.index].internal_command;
            if internal_command.is_script() {
                return summarize_command(internal_command, usize::MAX);
            }
            let (other_strs, indexed_blank_params) = self
                .logic
                .index_parameters_for_display(&internal_command.command);

            let styled_indexed_blank_params = indexed_blank_params
                .into_iter()
                .map(|indexed_blank_param| {
                    format!("<bold><italics>{}</italics></bold>", indexed_blank_param)
                })
                .collect::<Vec<String>>();

            let formatted_command: String = interleave(other_strs, styled_indexed_blank_params)
                .collect::<Vec<String>>()
                .join("");

            format_output(&formatted_command)
        })
        .with_page_size(self.logic.config.cli_display_limit as usize)
        .raw_prompt()?;

        Ok(commands[selected_command.index].clone())
    }

    /// Formats the commands for printing based on the user's preferred style.
    /// Returns the columns to be printed
    fn format_commands_for_printing(&self, commands: &[Command]) -> (Vec<String>, &str) {
        match self.logic.config.cli_print_style {
            logic::config::CliPrintStyle::All => (
                format_internal_commands(commands),
                "(Command | Tag | Note | Favourite [*])",
            ),
            logic::config::CliPrintStyle::CommandsOnly => (
                commands
                    .iter()
                    .map(|c| summarize_command(&c.internal_command, usize::MAX))
                    .collect(),
                "(Command)",
            ),
        }
    }

    pub fn fill_blank_params(
        &self,
        parsed_params: &[Parameter],
    ) -> Result<Vec<String>, PromptUserForCommandSelectionError> {
        Output::BlankParameter.print();
        let mut blank_index = 0;
        let blank_param_values: Vec<String> = parsed_params
            .iter()
            .filter(|param| param.kind.is_user_provided())
            .map(|param| {
                let label = match &param.name {
                    Some(name) => name.clone(),
                    None => {
                        blank_index += 1;
                        format!("?{{{blank_index}}}")
                    }
                };
                let prompt_text = format_output(&format!("<bold>Fill in {label}:</bold>"));
                if let SerializableParameter::Choice(p) = &param.kind {
                    let selected = Select::new(&prompt_text, p.options.clone()).raw_prompt()?;
                    return Ok(selected.value);
                }
                let prompt = Text::new(&prompt_text);
                match &param.kind {
                    // The default is used if the user presses enter without typing
                    SerializableParameter::Default(p) => prompt.with_default(&p.value).prompt(),
                    _ => prompt.prompt(),
                }
            })
            .collect::<Result<_, _>>()?;
        spacing();
        Ok(blank_param_values)
    }
}

#[derive(Error, Debug)]
pub enum CopyTextError {
    #[error("Failed to initialize the clipboard: {0}")]
    ClipboardInit(String),
    #[error("Failed to copy text to clipboard: {0}")]
    Copy(String),
}

pub fn copy_to_clipboard(text_to_copy: String) -> Result<(), CopyTextError> {
    let mut clipboard =
        Clipboard::new().map_err(|e| CopyTextError::ClipboardInit(e.to_string()))?;

    clipboard
        .set_text(text_to_copy)
        .map_err(|e| CopyTextError::Copy(e.to_string()))
}

/// Returns one row for each command, since the selected row is used to find the command
fn format_internal_commands(commands: &[Command]) -> Vec<String> {
    let (width, _) = terminal_size().unwrap_or((150, 0)); // Default to 150 if terminal size cannot be determined

    // Define maximum widths for each column
    let tag_width = std::cmp::max(width * 5 / 100, 8) as i32; // Tag gets 5% of the width or 8, whichever is more
    let favourite_width = 5;

    let remaining_width = std::cmp::max(width as i32 - tag_width - favourite_width - 12, 0);
    let command_width = remaining_width * 75 / 100; // Commands get 75% of remaining width
    let note_width = remaining_width - command_width;

    let mut table = Table::new();
    table.set_format(*format::consts::FORMAT_NO_BORDER_LINE_SEPARATOR);

    for command in commands {
        let truncated_tag = truncate_string(
            &single_line(command.internal_command.tag.as_deref().unwrap_or("")),
            tag_width as usize,
        );
        let truncated_command =
            summarize_command(&command.internal_command, command_width as usize);
        let truncated_note = truncate_string(
            &single_line(command.internal_command.note.as_deref().unwrap_or("")),
            note_width as usize,
        );

        table.add_row(Row::new(vec![
            Cell::new(&truncated_command),
            Cell::new(&truncated_tag),
            Cell::new(&truncated_note),
            Cell::new(if command.internal_command.favourite {
                "*"
            } else {
                ""
            }),
        ]));
    }

    let table_str = table.to_string();
    table_str.lines().map(|s| s.to_string()).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use data::models::InternalCommand;

    #[test]
    fn test_each_command_has_one_row() {
        let command = |id, text: &str, tag: &str, note: &str| Command {
            id,
            last_used: 0,
            internal_command: InternalCommand {
                name: None,
                command: text.to_string(),
                tag: Some(tag.to_string()),
                note: Some(note.to_string()),
                favourite: false,
            },
        };
        let rows = format_internal_commands(&[
            command(1, "first", "a\nb", "one\ntwo\r\n\nthree"),
            command(2, "second", "", ""),
            command(3, "echo a\necho b", "", "\n"),
        ]);

        assert_eq!(rows.len(), 3, "{rows:#?}");
        assert!(rows[0].contains("first") && rows[0].contains("one two"));
        assert!(rows[1].contains("second"));
        assert!(rows[2].contains("echo a"));
    }
}
