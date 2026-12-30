//! # Logic
//!
//! This crate handles the business logic of the application

pub mod command;
pub mod config;
pub mod external_editor;
pub mod format;
pub mod import_export;
pub mod parameters;
pub mod script;
mod search;
pub mod unsaved;

use config::{Config, ConfigReadError};
use data::dal::{sqlite::SqliteDbConnectionError, sqlite_dal::SqliteDal};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum LogicInitError {
    #[error("Failed to initalize the database connection: {0}")]
    Database(#[from] SqliteDbConnectionError),
    #[error("Failed to read from config file: {0}")]
    Config(#[from] ConfigReadError),
}

pub struct Logic {
    dal: SqliteDal,
    pub config: Config,
}

impl Logic {
    pub fn new(dal: SqliteDal) -> Result<Logic, LogicInitError> {
        Ok(Logic {
            dal,
            config: Config::read()?,
        })
    }

    /// Uses the commands and settings of the user
    pub fn try_default() -> Result<Logic, LogicInitError> {
        #[cfg(test)]
        panic!("Tests must not change the commands of the user. Use `test_logic` instead");

        #[cfg(not(test))]
        Ok(Self {
            dal: SqliteDal::new()?,
            config: Config::read()?,
        })
    }
}

/// Uses an empty database, which is deleted when this is dropped
#[cfg(test)]
pub(crate) struct TestLogic {
    logic: Logic,
    _dir: tempfile::TempDir,
}

#[cfg(test)]
impl std::ops::Deref for TestLogic {
    type Target = Logic;

    fn deref(&self) -> &Logic {
        &self.logic
    }
}

#[cfg(test)]
pub(crate) fn test_logic() -> TestLogic {
    let dir = tempfile::TempDir::new().unwrap();
    let path = dir.path().join("test.sqlite");
    let dal = SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap();
    TestLogic {
        logic: Logic {
            dal,
            config: Config::default(),
        },
        _dir: dir,
    }
}
