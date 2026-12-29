use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
/// Represents the properties of a command that the user will
/// have knowledge about
pub struct InternalCommand {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub command: String,
    pub tag: Option<String>,
    pub note: Option<String>,
    pub favourite: bool,
}

impl InternalCommand {
    pub fn is_script(&self) -> bool {
        is_script(&self.command)
    }
}

/// Whether this is a script with multiple lines, rather than a single command
pub fn is_script(command: &str) -> bool {
    command.trim().contains('\n')
}

#[derive(Debug, Clone, Serialize, Deserialize)]
/// Stores all properties of a command in the database
pub struct Command {
    pub id: i64,
    pub last_used: i64,
    pub internal_command: InternalCommand,
}
