use std::collections::HashMap;

use super::{ParameterError, default::RESERVED_NAMES, tokenizer::Token};

/// The named parameters defined in a command. ex. `@{env=staging}` defines `env`
pub(crate) struct Definitions<'a>(HashMap<&'a str, &'a str>);

impl<'a> Definitions<'a> {
    /// If a name is defined more than once, the first definition is used
    pub(crate) fn new(tokens: &[Token<'a>]) -> Self {
        let mut definitions = HashMap::new();
        for (name, value) in all_definitions(tokens) {
            definitions.entry(name).or_insert(value);
        }
        Self(definitions)
    }

    pub(crate) fn validate(&self, tokens: &[Token<'a>]) -> Result<(), ParameterError> {
        tokens.iter().try_for_each(|token| match token {
            Token::Parameter(s) => self.check(s),
            _ => Ok(()),
        })
    }

    /// Checks that the parameter can be defined, if it is a definition
    pub(crate) fn check(&self, parameter: &str) -> Result<(), ParameterError> {
        let Some((name, value)) = split_definition(parameter) else {
            return Ok(());
        };
        if RESERVED_NAMES.contains(&name) {
            return Err(ParameterError::ReservedName(name.to_string()));
        }
        if self.0.get(name).is_some_and(|v| *v != value) {
            return Err(ParameterError::ConflictingDefinitions(name.to_string()));
        }
        Ok(())
    }

    pub(crate) fn is_definition(parameter: &str) -> bool {
        split_definition(parameter).is_some()
    }

    pub(crate) fn names(&self) -> impl Iterator<Item = &'a str> {
        self.0.keys().copied()
    }

    /// Splits a parameter into its name, if it has one, and the parameter without a name.
    ///
    /// Both `@{env=staging}` and `@{env}` become `env` and `@{staging}`, provided that `env`
    /// is defined in the command.
    pub(crate) fn resolve(&self, parameter: &'a str) -> (Option<&'a str>, String) {
        let name = match split_definition(parameter) {
            Some((name, _)) => name,
            None => inner(parameter),
        };
        match self.0.get(name) {
            Some(value) => (Some(name), format!("@{{{value}}}")),
            None => (None, parameter.to_string()),
        }
    }
}

fn all_definitions<'a>(tokens: &[Token<'a>]) -> impl Iterator<Item = (&'a str, &'a str)> {
    tokens.iter().filter_map(|token| match token {
        Token::Parameter(s) => split_definition(s),
        _ => None,
    })
}

/// Returns None if the text before the `=` is not a valid name. This allows for default values
/// such as `@{https://example.com?a=b}`
fn split_definition(parameter: &str) -> Option<(&str, &str)> {
    let (name, value) = inner(parameter).split_once('=')?;
    let name = name.trim();

    let is_name = name.starts_with(|c: char| c.is_alphabetic() || c == '_')
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || c == '_' || c == '-');
    is_name.then_some((name, value.trim()))
}

fn inner(parameter: &str) -> &str {
    parameter
        .trim_start_matches("@{")
        .trim_end_matches('}')
        .trim()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_split_definition() {
        for (input, expected) in [
            ("@{env=staging}", Some(("env", "staging"))),
            ("@{ app-name = my app }", Some(("app-name", "my app"))),
            ("@{app=}", Some(("app", ""))),
            ("@{query=a=b}", Some(("query", "a=b"))),
            ("@{env}", None),
            ("@{}", None),
            ("@{=a}", None),
            ("@{--flag=a}", None),
            ("@{https://example.com?a=b}", None),
        ] {
            assert_eq!(split_definition(input), expected, "{input}");
        }
    }
}
