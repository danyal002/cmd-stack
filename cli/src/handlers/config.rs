use clap::{ArgAction, Args, Subcommand, ValueEnum};
use serde::{Deserialize, Serialize};
use std::fmt::Display;
use thiserror::Error;
use validator::Validate;

use crate::Cli;

#[derive(Debug, Error)]
pub enum ConfigError {
    #[error("Invalid value provided: {0}")]
    InvalidValue(String),
    #[error("Failed to read config: {0}")]
    ReadConfig(#[from] logic::config::ConfigReadError),
    #[error("Failed to write config: {0}")]
    WriteConfig(#[from] logic::config::ConfigWriteError),
}

#[derive(Debug, Subcommand)]
#[command(arg_required_else_help(true))]
pub enum ConfigArgs {
    /// Modify cli print style
    CliPrintStyle(CliPrintStyleArgs),

    /// Modify cli display limit
    CliDisplayLimit(CliDisplayLimitArgs),

    /// Modify string parameter min/max limits
    ParamStringLength(ParamStringLengthArgs),

    /// Modify integer parameter min/max limits
    ParamIntRange(ParamIntRangeArgs),

    /// Modify application theme
    Theme(ApplicationThemeArgs),

    /// Modify default terminal used in the UI to execute commands in
    UiDefaultTerminal(UiDefaultTerminalArgs),

    /// Modify whether scripts are formatted when they are saved after editing
    FormatOnSave(ToggleArgs),

    /// Modify whether scripts are formatted when they are added using the CLI
    FormatOnCliAdd(ToggleArgs),
}

#[derive(Debug, Args)]
#[command(arg_required_else_help(true))]
pub struct ToggleArgs {
    /// Whether this is enabled
    #[clap(action = ArgAction::Set)]
    pub enabled: bool,
}

#[derive(Debug, Args)]
#[command(arg_required_else_help(true))]
pub struct ApplicationThemeArgs {
    /// The application theme
    #[clap(value_enum)]
    pub theme: ApplicationTheme,
}

#[derive(Debug, Clone, ValueEnum, Serialize, Deserialize, Default)]
pub enum ApplicationTheme {
    #[default]
    System,
    Dark,
    Light,
}

#[derive(Debug, Args)]
#[command(arg_required_else_help(true))]
pub struct CliPrintStyleArgs {
    /// The new print style
    #[clap(value_enum)]
    pub style: CliPrintStyle,
}

#[derive(Debug, Args, Validate)]
#[command(arg_required_else_help(true))]
pub struct CliDisplayLimitArgs {
    #[validate(range(min = 1, message = "cli-display-limit must be at least 1"))]
    /// The new display limit (min. 1)
    pub value: u32,
}

#[derive(Debug, Args)]
#[command(arg_required_else_help(true))]
pub struct UiDefaultTerminalArgs {
    pub terminal_name: UiDefaultTerminal,
}

#[derive(Debug, Clone, ValueEnum, Serialize, Deserialize, Default)]
pub enum CliPrintStyle {
    #[default]
    All,
    CommandsOnly,
}

#[derive(Debug, Clone, ValueEnum, Serialize, Deserialize, Default)]
pub enum UiDefaultTerminal {
    Iterm,
    Ghostty,
    #[default]
    Terminal,
}

#[derive(Debug, Args, Validate)]
#[command(arg_required_else_help(true))]
pub struct ParamStringLengthArgs {
    /// The minimum length for string parameters (min. 1)
    #[validate(range(min = 1, message = "param-string-length-min must be at least 1"))]
    #[arg(long = "min")]
    pub min: Option<u32>,

    /// The maximum length for string parameters (min. 1)
    #[validate(range(min = 1, message = "param-string-length-max must be at least 1"))]
    #[arg(long = "max")]
    pub max: Option<u32>,
}

#[derive(Debug, Args, Validate)]
#[command(arg_required_else_help(true))]
pub struct ParamIntRangeArgs {
    /// The minimum value for integer parameters
    #[arg(long = "min")]
    pub min: Option<i32>,

    /// The maximum value for integer parameters
    #[arg(long = "max")]
    pub max: Option<i32>,
}

/// Combines the new (min, max) with the current values for whichever were not provided
fn resolve_min_max<T: PartialOrd + Display>(
    name: &str,
    new: (Option<T>, Option<T>),
    current: (T, T),
) -> Result<(T, T), ConfigError> {
    let min = new.0.unwrap_or(current.0);
    let max = new.1.unwrap_or(current.1);

    if min > max {
        return Err(ConfigError::InvalidValue(format!(
            "{name}-min ({min}) cannot be greater than {name}-max ({max})"
        )));
    }
    Ok((min, max))
}

impl Cli {
    /// Handles the config modification command
    pub fn handle_config_command(&mut self, config_args: ConfigArgs) -> Result<(), ConfigError> {
        match config_args {
            ConfigArgs::Theme(theme_args) => {
                self.logic.config.application_theme = theme_args.theme.into()
            }
            ConfigArgs::CliPrintStyle(cli_print_style_args) => {
                self.logic.config.cli_print_style = cli_print_style_args.style.into()
            }
            ConfigArgs::CliDisplayLimit(cli_display_limit_args) => {
                cli_display_limit_args
                    .validate()
                    .map_err(|e| ConfigError::InvalidValue(e.to_string()))?;

                self.logic.config.cli_display_limit = cli_display_limit_args.value
            }
            ConfigArgs::ParamStringLength(param_string_args) => {
                if param_string_args.min.is_none() && param_string_args.max.is_none() {
                    return Err(ConfigError::InvalidValue(
                        "No value(s) provided for param-string-length".to_string(),
                    ));
                }

                param_string_args
                    .validate()
                    .map_err(|e| ConfigError::InvalidValue(e.to_string()))?;

                let (min, max) = resolve_min_max(
                    "param-string-length",
                    (param_string_args.min, param_string_args.max),
                    (
                        self.logic.config.param_string_length_min,
                        self.logic.config.param_string_length_max,
                    ),
                )?;

                self.logic.config.param_string_length_min = min;
                self.logic.config.param_string_length_max = max;
            }
            ConfigArgs::ParamIntRange(param_int_args) => {
                if param_int_args.min.is_none() && param_int_args.max.is_none() {
                    return Err(ConfigError::InvalidValue(
                        "No value(s) provided for param-int-range".to_string(),
                    ));
                }

                let (min, max) = resolve_min_max(
                    "param-int-range",
                    (param_int_args.min, param_int_args.max),
                    (
                        self.logic.config.param_int_range_min,
                        self.logic.config.param_int_range_max,
                    ),
                )?;

                self.logic.config.param_int_range_min = min;
                self.logic.config.param_int_range_max = max;
            }
            ConfigArgs::UiDefaultTerminal(ui_default_terminal_args) => {
                self.logic.config.default_terminal =
                    Some(ui_default_terminal_args.terminal_name.into());
            }
            ConfigArgs::FormatOnSave(args) => self.logic.config.format_on_save = args.enabled,
            ConfigArgs::FormatOnCliAdd(args) => self.logic.config.format_on_cli_add = args.enabled,
        }
        Ok(self.logic.config.write()?)
    }
}

impl From<CliPrintStyle> for logic::config::CliPrintStyle {
    fn from(item: CliPrintStyle) -> Self {
        match item {
            CliPrintStyle::All => Self::All,
            CliPrintStyle::CommandsOnly => Self::CommandsOnly,
        }
    }
}

impl From<ApplicationTheme> for logic::config::ApplicationTheme {
    fn from(item: ApplicationTheme) -> Self {
        match item {
            ApplicationTheme::System => Self::System,
            ApplicationTheme::Dark => Self::Dark,
            ApplicationTheme::Light => Self::Light,
        }
    }
}

impl From<UiDefaultTerminal> for logic::config::UiDefaultTerminal {
    fn from(item: UiDefaultTerminal) -> Self {
        match item {
            UiDefaultTerminal::Iterm => Self::Iterm,
            UiDefaultTerminal::Ghostty => Self::Ghostty,
            UiDefaultTerminal::Terminal => Self::Terminal,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_resolve_min_max() {
        let resolve = |min, max| resolve_min_max("test", (min, max), (5, 10)).ok();

        // The value which is not provided is left unchanged
        assert_eq!(resolve(Some(3), None), Some((3, 10)));
        assert_eq!(resolve(Some(7), None), Some((7, 10)));
        assert_eq!(resolve(None, Some(20)), Some((5, 20)));
        assert_eq!(resolve(Some(1), Some(2)), Some((1, 2)));

        assert_eq!(resolve(Some(11), None), None);
        assert_eq!(resolve(None, Some(4)), None);
    }
}
