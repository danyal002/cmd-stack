use serde::Serialize;
use strsim::osa_distance;

use super::{
    named::Definitions,
    parser::{Parameter, SerializableParameter},
    tokenizer::{Token, tokenize},
};
use crate::Logic;

/// A place in a command where a parameter is used
#[derive(Debug, Serialize)]
pub struct ParameterUsage {
    /// The position in the command, in UTF-16 code units since these are used by JavaScript
    pub from: usize,
    pub to: usize,
    /// Whether this gives the parameter its name and value. ex. `@{env=staging}`
    pub is_definition: bool,
    /// None if the parameter is invalid
    pub parameter: Option<Parameter>,
    pub problem: Option<Problem>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "severity", content = "message", rename_all = "lowercase")]
pub enum Problem {
    /// The command cannot be saved
    Error(String),
    Warning(String),
}

impl Logic {
    /// Finds the parameters in a command as it is being edited.
    ///
    /// Unlike `parse_parameters`, this includes every use of a named parameter, and continues
    /// after invalid parameters.
    pub fn analyze_parameters(&self, command: &str) -> Vec<ParameterUsage> {
        let tokens = tokenize(command);
        let definitions = Definitions::new(&tokens);

        let mut usages = Vec::new();
        let mut position = Utf16Position::new(command);
        for token in &tokens {
            let Token::Parameter(text) = token else {
                continue;
            };
            let (name, unnamed_parameter) = definitions.resolve(text);
            let result = definitions
                .check(text)
                .and_then(|_| self.parse_parameter(unnamed_parameter));

            let (parameter, problem) = match result {
                Ok(kind) => {
                    let problem = match (&kind, name) {
                        (SerializableParameter::Default(p), None) => {
                            similar_name(&p.value, &definitions)
                                .map(|n| Problem::Warning(format!("Did you mean `@{{{n}}}`?")))
                        }
                        _ => None,
                    };
                    let name = name.map(str::to_string);
                    (Some(Parameter { name, kind }), problem)
                }
                Err(e) => (None, Some(Problem::Error(e.to_string()))),
            };

            // Tokens are slices of the command
            let start = text.as_ptr() as usize - command.as_ptr() as usize;
            usages.push(ParameterUsage {
                from: position.advance_to(start),
                to: position.advance_to(start + text.len()),
                is_definition: Definitions::is_definition(text),
                parameter,
                problem,
            });
        }
        usages
    }
}

/// Finds a name which the text is likely to be a misspelling of
fn similar_name<'a>(text: &str, definitions: &Definitions<'a>) -> Option<&'a str> {
    // Short names are too similar to each other
    if text.chars().count() < 3 {
        return None;
    }
    definitions
        .names()
        .filter(|name| name.chars().count() >= 3 && osa_distance(text, name) == 1)
        .min()
}

/// Converts increasing byte offsets to UTF-16 offsets
struct Utf16Position<'a> {
    text: &'a str,
    bytes: usize,
    utf16: usize,
}

impl<'a> Utf16Position<'a> {
    fn new(text: &'a str) -> Self {
        Self {
            text,
            bytes: 0,
            utf16: 0,
        }
    }

    fn advance_to(&mut self, bytes: usize) -> usize {
        self.utf16 += self.text[self.bytes..bytes].encode_utf16().count();
        self.bytes = bytes;
        self.utf16
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The text, name, whether it is a definition, and problem of a parameter
    type Summary = (String, Option<String>, bool, Option<String>);

    fn analyze(command: &str) -> Vec<Summary> {
        let utf16: Vec<u16> = command.encode_utf16().collect();
        let logic = Logic::try_default().unwrap();
        logic
            .analyze_parameters(command)
            .into_iter()
            .map(|usage| {
                let problem = usage.problem.map(|p| match p {
                    Problem::Error(message) => format!("error: {message}"),
                    Problem::Warning(message) => format!("warning: {message}"),
                });
                (
                    String::from_utf16(&utf16[usage.from..usage.to]).unwrap(),
                    usage.parameter.and_then(|p| p.name),
                    usage.is_definition,
                    problem,
                )
            })
            .collect()
    }

    fn valid(text: &str, name: Option<&str>, is_definition: bool) -> Summary {
        (
            text.to_string(),
            name.map(str::to_string),
            is_definition,
            None,
        )
    }

    #[test]
    fn test_every_use_is_included() {
        assert_eq!(
            analyze("é 🚀 @{env} @{env=prod}\n`@{escaped}` @{} 🚀@{int}"),
            [
                valid("@{env}", Some("env"), false),
                valid("@{env=prod}", Some("env"), true),
                valid("@{}", None, false),
                valid("@{int}", None, false),
            ]
        );
        assert!(analyze("no parameters").is_empty());
    }

    #[test]
    fn test_problems() {
        let problems = |command: &str| -> Vec<Option<String>> {
            analyze(command).into_iter().map(|(.., p)| p).collect()
        };
        let some = |s: &str| Some(s.to_string());

        assert_eq!(
            problems("@{int[9,1]} @{ok} @{string[3,2]}"),
            [
                some("error: The minimum (9) is larger than the maximum (1)"),
                None,
                some("error: The minimum (3) is larger than the maximum (2)"),
            ]
        );
        // Only the definition which differs from the first is marked
        assert_eq!(
            problems("@{a=1} @{a} @{a=2}"),
            [
                None,
                None,
                some("error: `a` is defined more than once with different values")
            ]
        );
        assert_eq!(
            problems("@{int=5}"),
            [some(
                "error: `int` is a parameter type and cannot be used as a name"
            )]
        );
        assert_eq!(
            problems("@{env=prod} @{evn} @{production} @{en}"),
            [None, some("warning: Did you mean `@{env}`?"), None, None]
        );
    }

    #[test]
    fn test_agrees_with_parser() {
        let logic = Logic::try_default().unwrap();
        for command in [
            "ls",
            "@{}",
            "@{a=1} @{a}",
            "@{a=1} @{a=2}",
            "@{int[2,1]}",
            "@{uuid=1}",
            "@{boolean}",
            "@{a=int[2,1]} @{a}",
            "@{env=prod} @{evn}",
            "`@{int[2,1]}`",
        ] {
            let has_error = logic
                .analyze_parameters(command)
                .iter()
                .any(|usage| matches!(usage.problem, Some(Problem::Error(_))));
            assert_eq!(
                has_error,
                logic.parse_parameters(command).is_err(),
                "{command}"
            );
        }
    }
}
