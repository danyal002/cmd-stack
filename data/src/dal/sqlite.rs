use super::migrations::migrate;
use sea_query::Iden;
use sqlx::SqlitePool;
use sqlx::sqlite::SqliteConnectOptions;
use std::fs;
use std::path::Path;
use std::str::FromStr;
use thiserror::Error;

#[derive(Error, Debug)]
pub enum SqliteDbConnectionError {
    #[error("Could not get the database path: {0}")]
    DbPath(String),

    #[error("Could not create sqlite options: {0}")]
    SqliteOptionsInitialization(#[source] sqlx::Error),

    #[error("Could not connect to the file: {0}")]
    PoolInitialization(#[source] sqlx::Error),

    #[error("Could not upgrade the database: {0}")]
    Migration(#[source] sqlx::Error),

    #[error("Could not back up the database before upgrading it: {0}")]
    Backup(#[source] std::io::Error),
}

pub(crate) struct SqliteConnectionPool {
    pub(crate) pool: SqlitePool,
}

impl SqliteConnectionPool {
    pub async fn new(db_path: Option<String>) -> Result<Self, SqliteDbConnectionError> {
        let db_path = match db_path {
            Some(path) => path,
            None => Self::default_db_path()?,
        };

        // Connections cache the tables, so only keep those which are opened after migrating
        let migration_pool = Self::create_connection_pool(&db_path).await?;
        let result = migrate(&migration_pool, Path::new(&db_path)).await;
        migration_pool.close().await;
        result?;

        let pool = Self::create_connection_pool(&db_path).await?;
        Ok(SqliteConnectionPool { pool })
    }

    /// Returns the default path to the database file. The default location for the database
    /// file is in the `cmdstack` directory which is located in the OS config directory.
    ///
    /// If the `cmdstack` directory does not exist, it is created
    fn default_db_path() -> Result<String, SqliteDbConnectionError> {
        let mut path = dirs::config_dir().ok_or_else(|| {
            SqliteDbConnectionError::DbPath("Could not get config directory".to_string())
        })?;
        path.push("cmdstack");

        // Create the config directory if it does not exist
        fs::create_dir_all(path.as_path()).map_err(|_| {
            SqliteDbConnectionError::DbPath(format!(
                "Could not create config directory: {:?}",
                path.to_str()
            ))
        })?;

        path.push("database.sqlite"); // Add the database file to the path
        path.to_str().map(|s| s.to_string()).ok_or_else(|| {
            SqliteDbConnectionError::DbPath("Could not generate the default db path".to_string())
        })
    }

    async fn create_connection_pool(db_path: &str) -> Result<SqlitePool, SqliteDbConnectionError> {
        let connect_options = SqliteConnectOptions::from_str(db_path)
            .map_err(SqliteDbConnectionError::SqliteOptionsInitialization)?
            .create_if_missing(true);

        SqlitePool::connect_with(connect_options)
            .await
            .map_err(SqliteDbConnectionError::PoolInitialization)
    }
}

#[derive(Iden)]
/// Command Table Schema
pub enum Command {
    Table,
    Id,
    Name,
    Command,
    Tag,
    Note,
    LastUsed,
    Favourite,
}
