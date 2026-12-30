//! Formatting scripts
//!
//! Formatting must never change what a script does, so the result is only used if it passes the
//! checks in this module.

use ruff_python_formatter::{FormatModuleError, PyFormatOptions, QuoteStyle, format_module_source};
use shuck_formatter::{
    FormattedSource, IndentStyle, ShellDialect, ShellFormatOptions, format_source,
};
use std::{
    io::Write,
    process::{Command, Stdio},
};
use thiserror::Error;

use crate::parameters::tokenizer::{Token, tokenize};

/// Formatting can reveal more to format, so it is repeated until nothing changes
const MAX_PASSES: usize = 4;

#[derive(Error, Debug, PartialEq)]
pub enum FormatError {
    #[error("Only shell and Python scripts can be formatted")]
    UnsupportedLanguage,
    #[error("The script has a syntax error: {0}")]
    Syntax(String),
    #[error("The script could not be formatted safely, so it was not changed")]
    Unsafe,
}

#[derive(Clone, Copy)]
enum Language {
    Python,
    /// The shell which will run the script
    Shell(&'static str),
}

/// Formats a script without changing its parameters
pub fn format_script(script: &str) -> Result<String, FormatError> {
    let script = script.trim().replace("\r\n", "\n");
    let language = detect_language(&script)?;
    let (source, placeholders) = replace_parameters(&script);

    let format = |source: &str| match language {
        Language::Python => format_python(source),
        Language::Shell(shell) => format_shell(source, shell),
    };
    let mut formatted = format(&source)?;
    for _ in 1..MAX_PASSES {
        // An error is no longer caused by the user's script, but by the formatter
        let next = format(&formatted).map_err(|_| FormatError::Unsafe)?;
        if next == formatted {
            break;
        }
        formatted = next;
    }

    // Formatters support newer versions of the shells than macOS includes, and may use syntax
    // which is not available in the older versions
    if let Language::Shell(shell) = language
        && is_valid(&source, shell)
        && !is_valid(&formatted, shell)
    {
        return Err(FormatError::Unsafe);
    }
    restore_parameters(&formatted, &placeholders)
        .map(|script| script.trim_end().to_string())
        .ok_or(FormatError::Unsafe)
}

fn detect_language(script: &str) -> Result<Language, FormatError> {
    let first_line = script.lines().next().unwrap_or_default();
    let Some(interpreter) = first_line.strip_prefix("#!") else {
        return Ok(Language::Shell("bash"));
    };
    // ex. "/bin/bash -e", "/usr/bin/env python3" or "/usr/bin/env -S bash -e"
    interpreter
        .split_whitespace()
        .map(|word| word.rsplit('/').next().unwrap_or(word))
        .find_map(|program| match program {
            "bash" => Some(Language::Shell("bash")),
            "sh" | "dash" => Some(Language::Shell("sh")),
            "zsh" => Some(Language::Shell("zsh")),
            _ if program.starts_with("python") => Some(Language::Python),
            _ => None,
        })
        .ok_or(FormatError::UnsupportedLanguage)
}

fn format_shell(script: &str, shell: &str) -> Result<String, FormatError> {
    let options = ShellFormatOptions::default()
        // `sh` supports the syntax of bash on macOS, since it is the same program
        .with_dialect(match shell {
            "zsh" => ShellDialect::Zsh,
            _ => ShellDialect::Bash,
        })
        .with_indent_style(IndentStyle::Space)
        .with_indent_width(2);

    match format_source(script, None, &options) {
        Ok(FormattedSource::Unchanged) => Ok(script.to_string()),
        Ok(FormattedSource::Formatted(formatted)) => Ok(formatted),
        Err(shuck_formatter::FormatError::Parse { message, line, .. }) => {
            Err(FormatError::Syntax(format!("{message} (line {line})")))
        }
        Err(shuck_formatter::FormatError::Internal(_)) => Err(FormatError::Unsafe),
    }
}

fn format_python(script: &str) -> Result<String, FormatError> {
    // Changing the quotes could break the script, since the values of parameters may contain them
    let options = PyFormatOptions::default().with_quote_style(QuoteStyle::Preserve);
    format_module_source(script, options)
        .map(|formatted| formatted.into_code())
        .map_err(|e| match e {
            FormatModuleError::ParseError(e) => {
                let position = e.location.start().to_usize();
                let line = script[..position].matches('\n').count() + 1;
                FormatError::Syntax(format!("{} (line {line})", e.error))
            }
            _ => FormatError::Unsafe,
        })
}

/// Checks the syntax of a script without running it. Returns false if this is not possible.
fn is_valid(script: &str, shell: &str) -> bool {
    let check = || -> std::io::Result<bool> {
        let mut child = Command::new(shell)
            .arg("-n")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        // The shell stops reading at the first error, which is not a problem here
        let _ = child
            .stdin
            .take()
            .expect("stdin is piped")
            .write_all(script.as_bytes());
        Ok(child.wait()?.success())
    };
    check().unwrap_or(false)
}

struct Placeholder<'a> {
    name: String,
    parameter: &'a str,
}

/// Replaces parameters with names, which are valid syntax anywhere that a value is
fn replace_parameters(script: &str) -> (String, Vec<Placeholder<'_>>) {
    let mut prefix = "p".to_string();
    while script.contains(&prefix) {
        prefix.push('_');
        prefix.push('p');
    }

    let mut source = String::new();
    let mut placeholders = Vec::new();
    let mut last_end = 0;
    for token in tokenize(script) {
        // Tokens are slices of the script
        let start_of = |s: &str| s.as_ptr() as usize - script.as_ptr() as usize;
        let range = match token {
            Token::Text(_) => continue,
            Token::Parameter(s) => start_of(s)..start_of(s) + s.len(),
            // Include the backticks, which would otherwise be formatted as a command substitution
            Token::Escaped(s) => start_of(s) - 1..start_of(s) + s.len() + 1,
        };
        let parameter = &script[range.clone()];
        // Has the same length if possible, since long lines are split in Python
        let name = format!("{prefix}{:04}", placeholders.len());
        let name = format!("{name:_<width$}", width = parameter.chars().count());

        source.push_str(&script[last_end..range.start]);
        source.push_str(&name);
        last_end = range.end;
        placeholders.push(Placeholder { name, parameter });
    }
    source.push_str(&script[last_end..]);
    (source, placeholders)
}

/// Returns None unless every parameter is still in the script, in the same order
fn restore_parameters(formatted: &str, placeholders: &[Placeholder]) -> Option<String> {
    let mut script = String::new();
    let mut rest = formatted;
    for Placeholder { name, parameter } in placeholders {
        let (before, after) = rest.split_once(name.as_str())?;
        script.push_str(before);
        script.push_str(parameter);
        rest = after;
    }
    script.push_str(rest);

    let is_missing = placeholders.iter().any(|p| script.contains(&p.name));
    (!is_missing).then_some(script)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_shell() {
        let script = "#!/bin/bash\nif [ -z \"$1\" ]\nthen\necho   hi>out\n      ls | grep x &&  exit 1\nfi\n\n\n";
        let expected =
            "#!/bin/bash\nif [ -z \"$1\" ]; then\n  echo hi >out\n  ls | grep x && exit 1\nfi";
        assert_eq!(format_script(script).unwrap(), expected);
        assert_eq!(format_script(expected).unwrap(), expected);
    }

    #[test]
    fn test_python_quotes_are_kept() {
        let script = "#!/usr/bin/env python3\na = '?{body=}'\nb = \"?{name=}\"\nc = f'{a}'\n";
        assert_eq!(format_script(script).unwrap().trim(), script.trim());
    }

    #[test]
    fn test_python() {
        let script = "#!/usr/bin/env python3\nimport sys\ndef f( a,b ):\n  return a+b\nprint(f(?{x=1},'?{y=it's}'))";
        let expected = "#!/usr/bin/env python3\nimport sys\n\n\ndef f(a, b):\n    return a + b\n\n\nprint(f(?{x=1}, '?{y=it's}'))";
        assert_eq!(format_script(script).unwrap(), expected);
    }

    #[test]
    fn test_parameters_are_not_changed() {
        let script = "\
if true; then
sleep   ?{@int[1, 9]}
?{cmd=ls  -a}   >  ?{file=a  b}
for x in ?{} ?{a}?{b=c;d}; do echo \"?{a}  $x\"; done
git show   `HEAD?{1}`   `cat   ?{file}`
?{var}=1
echo $((  ?{n=3}+1 ))
fi";
        let expected = "\
if true; then
  sleep ?{@int[1, 9]}
  ?{cmd=ls  -a} >?{file=a  b}
  for x in ?{} ?{a}?{b=c;d}; do echo \"?{a}  $x\"; done
  git show `HEAD?{1}` $(cat ?{file})
  ?{var}=1
  echo $((?{n=3} + 1))
fi";
        assert_eq!(format_script(script).unwrap(), expected);
        assert_eq!(format_script(expected).unwrap(), expected);
    }

    #[test]
    fn test_strings_and_heredocs_are_not_changed() {
        let script = "cat <<EOF\n   keep  this ?{a}\n\tand this\nEOF\necho 'a   b\n   c'";
        assert_eq!(format_script(script).unwrap(), script);
    }

    #[test]
    fn test_errors() {
        assert!(matches!(
            format_script("if true\necho a"),
            Err(FormatError::Syntax(_))
        ));
        let error = format_script("#!/usr/bin/python3\ndef f(:\n  1").unwrap_err();
        assert!(error.to_string().ends_with("(line 2)"), "{error}");
        assert_eq!(
            format_script("#!/usr/bin/env ruby\nputs 1"),
            Err(FormatError::UnsupportedLanguage)
        );
    }

    #[test]
    fn test_result_is_valid_in_the_installed_shell() {
        // The formatter removes the opening parenthesis of the pattern, which bash 3.2 needs
        let script = "x=$(case a in (a)  echo b;; esac)\necho $x";
        match format_script(script) {
            Ok(formatted) => assert!(is_valid(&formatted, "bash")),
            Err(e) => assert_eq!(e, FormatError::Unsafe),
        }
    }

    #[test]
    fn test_detect_language() {
        let shell = |first_line: &str| match detect_language(first_line) {
            Ok(Language::Shell(shell)) => shell,
            Ok(Language::Python) => "python",
            Err(_) => "unsupported",
        };
        for (first_line, expected) in [
            ("echo a", "bash"),
            ("#!/bin/bash -e", "bash"),
            ("#!/bin/sh", "sh"),
            ("#!/usr/bin/env zsh", "zsh"),
            ("#!/usr/bin/env -S bash -e", "bash"),
            ("#!/usr/bin/env python3.12", "python"),
            ("#!/usr/bin/perl", "unsupported"),
        ] {
            assert_eq!(shell(first_line), expected, "{first_line}");
        }
    }
}
