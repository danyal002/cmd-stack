mod args;
mod editor;
mod handlers;
pub mod outputs;
pub mod utils;

use args::{CmdStackArgs, Command};
use clap::Parser;
use handlers::add::HandleAddError;
use handlers::delete::HandleDeleteError;
use handlers::search::HandleSearchError;
use handlers::update::HandleUpdateError;
use log::{LevelFilter, SetLoggerError, error};
use log4rs::append::file::FileAppender;
use log4rs::config::runtime::ConfigErrors;
use log4rs::config::{Appender, Config, Root};
use logic::Logic;
use logic::command::{AddCommandError, UpdateCommandError};
use outputs::{ErrorOutput, Output};
use std::process::ExitCode;
use thiserror::Error;

#[derive(Error, Debug)]
enum LoggerInitializationError {
    #[error("Could not get the log file path: {0}")]
    LogPath(String),

    #[error("Could not create the log file: {0}")]
    CreatingLogFile(#[from] std::io::Error),

    #[error("Could not create config: {0}")]
    CreatingLogConfig(#[from] ConfigErrors),

    #[error("Could not initialize logger: {0}")]
    InitializingLogger(#[from] SetLoggerError),
}

/// Set up logging for CLI
///
/// If we are doing local development, set up environment logger.
/// Otherwise (if the app was built with the `--release` flag), send logs to a file in the user's file statem.
fn initialize_logger() -> Result<(), LoggerInitializationError> {
    if cfg!(debug_assertions) {
        // Set up environment logger
        env_logger::Builder::new()
            .filter(None, LevelFilter::Info)
            .init();
    } else {
        // Log file path: $HOME/.config/cmdstack/cmdstack.log
        let config_dir = match dirs::config_dir() {
            Some(dir) => match dir.to_str() {
                Some(path) => path.to_string(),
                None => {
                    return Err(LoggerInitializationError::LogPath(
                        "Could not convert config directory to string".to_string(),
                    ));
                }
            },
            None => {
                return Err(LoggerInitializationError::LogPath(
                    "Could not get config directory".to_string(),
                ));
            }
        };
        let logfile_path = config_dir + "/cmdstack/cmdstack.log";

        let logfile = FileAppender::builder().build(logfile_path)?;

        let config = Config::builder()
            .appender(Appender::builder().build("logfile", Box::new(logfile)))
            .build(Root::builder().appender("logfile").build(LevelFilter::Info))?;

        log4rs::init_config(config)?;
    }

    Ok(())
}

pub struct Cli {
    logic: Logic,
}

fn main() -> ExitCode {
    let _ = initialize_logger().map_err(|e| {
        ErrorOutput::Logger.print();
        println!("{:?}", e);
        std::process::exit(1);
    });

    let logic = Logic::try_default().unwrap_or_else(|e| {
        ErrorOutput::Logic.print();
        println!("{:?}", e);
        std::process::exit(1);
    });
    let mut cli = Cli { logic };

    // Configure inquire
    inquire::set_global_render_config(inquire::ui::RenderConfig {
        prompt: inquire::ui::StyleSheet::default().with_fg(inquire::ui::Color::LightBlue),
        ..Default::default()
    });

    let args = CmdStackArgs::parse();

    let mut exit_code = ExitCode::SUCCESS;
    match args.command {
        Command::Add(add_args) => match cli.handle_add_command(add_args) {
            Ok(_) => Output::AddCommandSuccess.print(),
            Err(e) => {
                match e {
                    HandleAddError::Inquire(_) => ErrorOutput::UserInput.print(),
                    HandleAddError::ReadFile(..) => {
                        ErrorOutput::AddCommand.print();
                        println!("{e}\n");
                    }
                    HandleAddError::LogicAdd(AddCommandError::Parameter(ref reason)) => {
                        ErrorOutput::AddCommand.print();
                        println!("{reason}\n");
                    }
                    _ => ErrorOutput::AddCommand.print(),
                };
                error!("Error occurred while adding command: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Update(update_args) => match cli.handle_update_command(update_args) {
            Ok(_) => Output::UpdateCommandSuccess.print(),
            Err(e) => {
                match e {
                    HandleUpdateError::NoCommandFound => Output::NoCommandsFound.print(),
                    HandleUpdateError::Inquire(_) => ErrorOutput::UserInput.print(),
                    HandleUpdateError::Edit(_) => {
                        ErrorOutput::UpdateCommand.print();
                        println!("{e}\n");
                    }
                    HandleUpdateError::SelectCommand(_) => ErrorOutput::UserInput.print(),
                    HandleUpdateError::LogicUpdate(UpdateCommandError::Parameter(ref reason)) => {
                        ErrorOutput::UpdateCommand.print();
                        println!("{reason}\n");
                    }
                    _ => ErrorOutput::UpdateCommand.print(),
                };
                error!("Error occurred while updating command: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Delete(delete_args) => match cli.handle_delete_command(delete_args) {
            Ok(_) => Output::DeleteCommandSuccess.print(),
            Err(e) => {
                match e {
                    HandleDeleteError::NoCommandsFound => Output::NoCommandsFound.print(),
                    HandleDeleteError::Inquire(_) => ErrorOutput::UserInput.print(),
                    HandleDeleteError::SelectCommand(_) => ErrorOutput::UserInput.print(),
                    _ => ErrorOutput::DeleteCommand.print(),
                };
                error!("Error occurred while deleting command: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Search(search_args) => match cli.handle_search_command(search_args) {
            Ok(_) => Output::CommandCopiedToClipboard.print(),
            Err(e) => {
                match e {
                    HandleSearchError::NoCommandFound => Output::NoCommandsFound.print(),
                    HandleSearchError::Inquire(_) => ErrorOutput::UserInput.print(),
                    HandleSearchError::Edit(_) | HandleSearchError::ExecuteCommandInTerminal(_) => {
                        ErrorOutput::SearchCommand.print();
                        println!("{e}\n");
                    }
                    HandleSearchError::SelectCommand(_) => ErrorOutput::UserInput.print(),
                    _ => ErrorOutput::SearchCommand.print(),
                };
                error!("Error occurred while searching commands: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Export(export_args) => match cli.handle_export_command(export_args) {
            Ok(file_path) => Output::ExportCommandsSuccess(&file_path).print(),
            Err(e) => {
                ErrorOutput::Export.print();
                error!("Error occurred while exporting commands: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Import(import_args) => match cli.handle_import_command(import_args) {
            Ok((num, file_path)) => Output::ImportCommandsSuccess(num, &file_path).print(),
            Err(e) => {
                ErrorOutput::Import.print();
                error!("Error occurred while importing commands: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
        Command::Config(config_args) => match cli.handle_config_command(config_args) {
            Ok(()) => Output::ConfigUpdate.print(),
            Err(e) => {
                ErrorOutput::Config.print();
                error!("Error occurred while updating config: {:?}", e);
                exit_code = ExitCode::FAILURE;
            }
        },
    }

    exit_code
}
