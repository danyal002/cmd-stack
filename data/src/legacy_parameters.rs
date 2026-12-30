//! The syntax of parameters before `?{}`
//!
//! This is only used to convert commands from older databases and exports. It must not change,
//! even if the syntax of parameters does.

use regex::Regex;
use std::sync::LazyLock;

/// Matches parameters and backtick spans. Wrapping a single word in backticks escaped the
/// parameters in it, which is captured as `word`
static TOKEN_REGEX: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"`(?P<word>(?:@\{[^}`]*\}|[^`\s])*)`|`[^`]*`|@\{[^}]*\}").unwrap()
});
static OLD_PARAMETER_REGEX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"@\{([^}]*)\}").unwrap());
static NEW_PARAMETER_REGEX: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\?\{[^}`]*\}").unwrap());

/// What `@{name=value}` meant when a command was saved
#[derive(Clone, Copy, PartialEq)]
pub enum NamedParameters {
    /// The name could be used to repeat the value
    Supported,
    /// It was a default value with the text `name=value`, as in v1.1.0
    Unsupported,
}

/// Converts the parameters of a command to the new syntax, without changing what the command does
pub fn convert_parameters(command: &str, named: NamedParameters) -> String {
    let mut converted = String::new();
    let mut last_end = 0;
    for caps in TOKEN_REGEX.captures_iter(command) {
        let token = caps.get(0).unwrap();
        converted += &escape(&command[last_end..token.start()]);
        last_end = token.end();

        match caps.name("word") {
            Some(word) if OLD_PARAMETER_REGEX.is_match(word.as_str()) => {
                // This is no longer a parameter, so it does not have to be escaped
                converted += &escape(word.as_str());
            }
            _ => {
                converted += &OLD_PARAMETER_REGEX
                    .replace_all(token.as_str(), |caps: &regex::Captures| {
                        convert_parameter(caps[1].trim(), named)
                    });
            }
        }
    }
    converted + &escape(&command[last_end..])
}

/// Escapes text which would now be a parameter
fn escape(text: &str) -> String {
    NEW_PARAMETER_REGEX.replace_all(text, "`$0`").into_owned()
}

fn convert_parameter(content: &str, named: NamedParameters) -> String {
    let Some((name, value)) = split_name(content) else {
        return format!("?{{{}}}", convert_type(content));
    };
    match named {
        NamedParameters::Supported => format!("?{{{name}={}}}", convert_type(value)),
        NamedParameters::Unsupported => {
            let text = &content[..content.len() - value.len()];
            // The value was text as well, so it can also contain a `=` or the name of a type
            match split_name(value) {
                Some(_) => format!("{text}{}", convert_parameter(value, named)),
                None => format!("{text}?{{{value}}}"),
            }
        }
    }
}

fn split_name(content: &str) -> Option<(&str, &str)> {
    let (name, value) = content.split_once('=')?;
    let name = name.trim();
    let is_name = name.starts_with(|c: char| c.is_alphabetic() || c == '_')
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-');
    is_name.then_some((name, value.trim()))
}

fn convert_type(value: &str) -> String {
    match value.split('[').next().unwrap_or_default().trim() {
        "string" | "int" | "bool" | "uuid" => format!("@{value}"),
        // The name of this type before v1.1.0
        "boolean" => "@bool".to_string(),
        _ => value.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::{NamedParameters::*, *};

    #[test]
    fn test_convert_parameters() {
        for (command, expected) in [
            ("ls -la", "ls -la"),
            ("a @{} @{b} @{ c d }", "a ?{} ?{b} ?{c d}"),
            (
                "@{int}@{int[1, 2]} @{uuid}",
                "?{@int}?{@int[1, 2]} ?{@uuid}",
            ),
            ("@{string[5,9]} @{boolean}", "?{@string[5,9]} ?{@bool}"),
            ("@{internal} @{@types/node}", "?{internal} ?{@types/node}"),
            ("@{https://a.com?b=c}", "?{https://a.com?b=c}"),
            // Unfinished parameters were text
            ("echo @{ @ {", "echo @{ @ {"),
            // Refs of git do not have to be escaped anymore
            ("git diff `HEAD@{1}` @{main}", "git diff HEAD@{1} ?{main}"),
            ("`HEAD@{2 days ago}`", "HEAD@{2 days ago}"),
            ("echo `cat @{file}` `date`", "echo `cat ?{file}` `date`"),
            // This was text, but is a parameter now
            ("ls ?{a,b} @{c}", "ls `?{a,b}` ?{c}"),
        ] {
            assert_eq!(convert_parameters(command, Supported), expected);
            assert_eq!(convert_parameters(command, Unsupported), expected);
        }
    }

    #[test]
    fn test_convert_named_parameters() {
        for (command, supported, unsupported) in [
            (
                "@{ENV=prod} @{ENV}",
                "?{ENV=prod} ?{ENV}",
                "ENV=?{prod} ?{ENV}",
            ),
            ("@{app=}", "?{app=}", "app=?{}"),
            ("@{id=uuid}", "?{id=@uuid}", "id=?{uuid}"),
            ("@{ a = b=c }", "?{a=b=c}", "a = b=?{c}"),
        ] {
            assert_eq!(convert_parameters(command, Supported), supported);
            assert_eq!(convert_parameters(command, Unsupported), unsupported);
        }
    }
}
