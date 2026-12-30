use super::sqlite::SqliteDbConnectionError;
use crate::legacy_parameters::{NamedParameters, convert_parameters};
use sqlx::{AssertSqlSafe, SqliteConnection, SqlitePool};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU32, Ordering},
};

enum Migration {
    Sql(&'static str),
    /// Converts the parameters in every command from `@{}` to `?{}`
    ConvertParameters,
}

/// The steps which upgrade the database, in order. The `user_version` of a database is the
/// number of migrations that have been applied to it.
///
/// Released migrations must not be changed. Older versions of the app can open a newer database,
/// so only add columns which are optional.
const MIGRATIONS: [Migration; 2] = [
    // Databases from before migrations were added have a version of 0, but may have the table
    Migration::Sql(
        r#"
    CREATE TABLE IF NOT EXISTS "command" (
        "id" integer NOT NULL PRIMARY KEY AUTOINCREMENT,
        "command" varchar NOT NULL,
        "tag" varchar,
        "note" varchar,
        "last_used" integer DEFAULT 0,
        "favourite" boolean DEFAULT FALSE
    );
    ALTER TABLE "command" ADD COLUMN "name" varchar;
    "#,
    ),
    Migration::ConvertParameters,
];

pub(super) async fn migrate(
    pool: &SqlitePool,
    db_path: &Path,
) -> Result<(), SqliteDbConnectionError> {
    if version(pool).await? >= MIGRATIONS.len() {
        return Ok(());
    }
    // This cannot be done in a transaction
    let backup = back_up(pool, db_path).await?;

    // Takes the write lock immediately, so that only one process migrates the database
    let mut tx = pool
        .begin_with("BEGIN IMMEDIATE")
        .await
        .map_err(SqliteDbConnectionError::Migration)?;

    // Another process may have migrated the database while we waited for the lock
    let version = version(&mut *tx).await?;
    if version >= MIGRATIONS.len() {
        if let Some(backup) = backup {
            let _ = fs::remove_file(backup);
        }
        return Ok(());
    }
    // Only kept now that we know it was created before the database was migrated
    if let Some(backup) = backup {
        fs::rename(backup, db_path.with_extension("backup.sqlite"))
            .map_err(SqliteDbConnectionError::Backup)?;
    }

    for migration in &MIGRATIONS[version..] {
        match migration {
            Migration::Sql(sql) => sqlx::raw_sql(*sql).execute(&mut *tx).await.map(|_| ()),
            Migration::ConvertParameters => {
                // Both features were added after v1.1.0, which has a version of 0
                let named = match version {
                    0 => NamedParameters::Unsupported,
                    _ => NamedParameters::Supported,
                };
                convert_commands(&mut tx, named).await
            }
        }
        .map_err(SqliteDbConnectionError::Migration)?;
    }
    let set_version = format!("PRAGMA user_version = {}", MIGRATIONS.len());
    sqlx::raw_sql(AssertSqlSafe(set_version))
        .execute(&mut *tx)
        .await
        .map_err(SqliteDbConnectionError::Migration)?;

    tx.commit()
        .await
        .map_err(SqliteDbConnectionError::Migration)
}

async fn convert_commands(
    connection: &mut SqliteConnection,
    named: NamedParameters,
) -> Result<(), sqlx::Error> {
    let commands: Vec<(i64, String)> = sqlx::query_as("SELECT id, command FROM command")
        .fetch_all(&mut *connection)
        .await?;
    for (id, command) in commands {
        sqlx::query("UPDATE command SET command = ? WHERE id = ?")
            .bind(convert_parameters(&command, named))
            .bind(id)
            .execute(&mut *connection)
            .await?;
    }
    Ok(())
}

async fn version(
    executor: impl sqlx::SqliteExecutor<'_>,
) -> Result<usize, SqliteDbConnectionError> {
    let version: i64 = sqlx::query_scalar("PRAGMA user_version")
        .fetch_one(executor)
        .await
        .map_err(SqliteDbConnectionError::Migration)?;
    Ok(version.max(0) as usize)
}

/// Copies the database to a temporary file next to it, unless it is new
async fn back_up(
    pool: &SqlitePool,
    db_path: &Path,
) -> Result<Option<PathBuf>, SqliteDbConnectionError> {
    let has_commands: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'command')",
    )
    .fetch_one(pool)
    .await
    .map_err(SqliteDbConnectionError::Migration)?;
    if !has_commands {
        return Ok(None);
    }

    // SQLite does not overwrite files, and the database may be opened more than once at a time
    static BACKUP_COUNT: AtomicU32 = AtomicU32::new(0);
    let count = BACKUP_COUNT.fetch_add(1, Ordering::Relaxed);
    let temp_path = db_path.with_extension(format!("backup.{}-{count}.tmp", std::process::id()));
    let _ = fs::remove_file(&temp_path);
    sqlx::query("VACUUM INTO ?")
        .bind(temp_path.to_string_lossy().into_owned())
        .execute(pool)
        .await
        .map_err(SqliteDbConnectionError::Migration)?;

    Ok(Some(temp_path))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{dal::sqlite_dal::SqliteDal, models::InternalCommand};
    use sqlx::sqlite::SqliteConnectOptions;
    use tempfile::TempDir;

    /// The table as created by v1.1.0 and earlier
    const OLD_TABLE: &str = r#"CREATE TABLE "command" ( "id" integer NOT NULL PRIMARY KEY AUTOINCREMENT, "command" varchar NOT NULL, "tag" varchar, "note" varchar, "last_used" integer DEFAULT 0, "favourite" boolean DEFAULT FALSE );
        INSERT INTO command (command, tag, note, last_used, favourite) VALUES ('ls', 'files', NULL, 5, TRUE), ('it''s', NULL, 'é', 6, FALSE);"#;

    async fn connect(path: &Path) -> SqlitePool {
        let options = SqliteConnectOptions::new()
            .filename(path)
            .create_if_missing(true);
        SqlitePool::connect_with(options).await.unwrap()
    }

    #[tokio::main]
    async fn old_database(dir: &TempDir) -> PathBuf {
        let path = dir.path().join("database.sqlite");
        let pool = connect(&path).await;
        sqlx::raw_sql(OLD_TABLE).execute(&pool).await.unwrap();
        pool.close().await;
        path
    }

    #[tokio::main]
    async fn execute(path: &Path, sql: &'static str) {
        let pool = connect(path).await;
        sqlx::raw_sql(sql).execute(&pool).await.unwrap();
        pool.close().await;
    }

    fn open(path: &Path) -> SqliteDal {
        SqliteDal::new_with_custom_path(path.to_string_lossy().into_owned()).unwrap()
    }

    #[tokio::main]
    async fn commands(dal: &SqliteDal) -> Vec<(i64, i64, InternalCommand)> {
        let commands = dal.get_all_commands(false, false).await.unwrap();
        commands
            .into_iter()
            .map(|c| (c.id, c.last_used, c.internal_command))
            .collect()
    }

    #[tokio::main]
    async fn version_of(path: &Path) -> usize {
        version(&connect(path).await).await.unwrap()
    }

    fn file_names(dir: &TempDir) -> Vec<std::ffi::OsString> {
        let files = fs::read_dir(dir.path()).unwrap();
        let mut files: Vec<_> = files.map(|f| f.unwrap().file_name()).collect();
        files.sort();
        files
    }

    fn expected() -> Vec<(i64, i64, InternalCommand)> {
        let command =
            |command: &str, tag: Option<&str>, note: Option<&str>, favourite| InternalCommand {
                name: None,
                command: command.to_string(),
                tag: tag.map(str::to_string),
                note: note.map(str::to_string),
                favourite,
            };
        vec![
            (1, 5, command("ls", Some("files"), None, true)),
            (2, 6, command("it's", None, Some("é"), false)),
        ]
    }

    #[test]
    fn test_upgrade_keeps_commands_and_creates_backup() {
        let dir = TempDir::new().unwrap();
        let path = old_database(&dir);

        assert_eq!(commands(&open(&path)), expected());
        // Opening it again does not migrate it again
        assert_eq!(commands(&open(&path)), expected());

        assert_eq!(
            file_names(&dir),
            ["database.backup.sqlite", "database.sqlite"]
        );

        // The backup is a working database
        let backup = dir.path().join("database.backup.sqlite");
        assert_eq!(version_of(&backup), 0);
        assert_eq!(commands(&open(&backup)), expected());
    }

    #[test]
    fn test_parameters_are_converted_once() {
        // Named parameters were added along with the first migration
        for (first_version, expected) in [
            (0, "git diff HEAD@{1} A=?{b} ?{@int}"),
            (1, "git diff HEAD@{1} ?{A=b} ?{@int}"),
        ] {
            let dir = TempDir::new().unwrap();
            let path = old_database(&dir);
            execute(
                &path,
                "UPDATE command SET command = 'git diff `HEAD@{1}` @{A=b} @{int}'",
            );
            if first_version == 1 {
                execute(
                    &path,
                    "ALTER TABLE command ADD COLUMN name varchar; PRAGMA user_version = 1",
                );
            }
            for _ in 0..2 {
                for (.., command) in commands(&open(&path)) {
                    assert_eq!(command.command, expected);
                }
            }
        }
    }

    #[test]
    fn test_new_database_has_no_backup() {
        let dir = TempDir::new().unwrap();
        assert!(commands(&open(&dir.path().join("database.sqlite"))).is_empty());
        assert!(!dir.path().join("database.backup.sqlite").exists());
    }

    #[test]
    fn test_concurrent_upgrades() {
        let dir = TempDir::new().unwrap();
        let path = old_database(&dir);

        std::thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| assert_eq!(commands(&open(&path)), expected()));
            }
        });

        assert_eq!(
            file_names(&dir),
            ["database.backup.sqlite", "database.sqlite"]
        );
        let backup = dir.path().join("database.backup.sqlite");
        assert_eq!(version_of(&backup), 0);
    }
}
