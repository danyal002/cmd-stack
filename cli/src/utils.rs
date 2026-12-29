use data::models::{InternalCommand, is_script};
use logic::format::format_script;

pub fn truncate_string(s: &str, width: usize) -> String {
    if s.chars().count() > width {
        if width < 3 {
            "...".to_string()
        } else {
            format!("{}...", s.chars().take(width - 3).collect::<String>())
        }
    } else {
        s.to_string()
    }
}

/// Replaces line breaks, and any other whitespace, with single spaces
pub fn single_line(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Describes a command on a single line, including its name if it has one.
///
/// Scripts are shown as their first line and the number of lines after it
pub fn summarize_command(command: &InternalCommand, width: usize) -> String {
    let lines: Vec<&str> = command.command.trim().lines().collect();
    let first_line = lines
        .iter()
        .find(|line| !line.trim().is_empty() && !line.starts_with("#!"))
        .or(lines.first())
        .unwrap_or(&"");

    let suffix = match lines.len() {
        0 | 1 => String::new(),
        2 => " (+1 line)".to_string(),
        n => format!(" (+{} lines)", n - 1),
    };
    let summary = match &command.name {
        Some(name) => format!("{name}: {first_line}"),
        None => first_line.to_string(),
    };
    let summary_width = width.saturating_sub(suffix.len());
    truncate_string(&summary, summary_width) + &suffix
}

/// Formats a command if it is a script. If this fails, the script is kept as it is.
pub fn format_if_script(command: String) -> String {
    if !is_script(&command) {
        return command;
    }
    format_script(&command).unwrap_or_else(|reason| {
        println!("The script was not formatted: {reason}");
        command
    })
}

/// Returns None if the provided string is empty.
/// If a string only contains whitespace, None is returned.
pub fn none_if_empty(s: String) -> Option<String> {
    if !s.trim().is_empty() { Some(s) } else { None }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn must_truncate() {
        assert_eq!("...", truncate_string("abc", 2));
        assert_eq!("...", truncate_string("abcd", 3));
        assert_eq!("a...", truncate_string("abcde", 4))
    }

    #[test]
    fn fits() {
        assert_eq!("ab", truncate_string("ab", 2));
        assert_eq!("ab", truncate_string("ab", 3));
        assert_eq!("abc", truncate_string("abc", 3));
        assert_eq!("abcd", truncate_string("abcd", 7));
    }

    #[test]
    fn test_none_if_empty() {
        assert_eq!(none_if_empty("".to_string()), None);
        assert_eq!(none_if_empty("   ".to_string()), None);
        assert_eq!(
            none_if_empty("non-empty".to_string()),
            Some("non-empty".to_string())
        );
        assert_eq!(
            none_if_empty("  non-empty  ".to_string()),
            Some("  non-empty  ".to_string())
        );
    }

    #[test]
    fn test_summarize_command() {
        let summarize = |name: Option<&str>, command: &str, width| {
            let command = InternalCommand {
                name: name.map(str::to_string),
                command: command.to_string(),
                tag: None,
                note: None,
                favourite: false,
            };
            summarize_command(&command, width)
        };
        let script = "#!/bin/bash\n\necho hello\nls\n";

        assert_eq!(summarize(None, "ls -a", 80), "ls -a");
        assert_eq!(summarize(Some("List"), "ls -a", 80), "List: ls -a");
        assert_eq!(summarize(None, script, 80), "echo hello (+3 lines)");
        assert_eq!(summarize(None, "a\nb", 80), "a (+1 line)");
        assert_eq!(summarize(None, "#!/bin/bash", 80), "#!/bin/bash");
        assert_eq!(
            summarize(Some("Say hi"), script, 21),
            "Say hi:... (+3 lines)"
        );
    }
}
