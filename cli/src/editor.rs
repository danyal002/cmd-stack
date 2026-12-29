use std::{env, fs, io, process::Command};

/// Opens the text in the user's editor, and returns the edited text
pub fn edit(text: &str) -> io::Result<String> {
    // The extension enables syntax highlighting
    let is_python = text.lines().next().is_some_and(|l| l.contains("python"));
    let file = tempfile::Builder::new()
        .prefix("cmdstack-edit-")
        .suffix(if is_python { ".py" } else { ".sh" })
        .tempfile()?;
    fs::write(file.path(), format!("{}\n", text.trim_end()))?;

    let editor = ["VISUAL", "EDITOR"]
        .iter()
        .filter_map(|name| env::var(name).ok())
        .find(|editor| !editor.trim().is_empty())
        .unwrap_or("vi".to_string());

    // The editor may include arguments, ex. "code --wait"
    let status = Command::new("sh")
        .args(["-c", &format!("{editor} \"$1\""), "sh"])
        .arg(file.path())
        .status()?;
    if !status.success() {
        return Err(io::Error::other(format!("`{editor}` failed ({status})")));
    }

    Ok(fs::read_to_string(file.path())?.trim_end().to_string())
}
