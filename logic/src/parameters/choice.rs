use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::ParameterError;

/// A parameter where the user chooses one of the options. ex. `?{@choice[dev,prod]}`
///
/// An option can be empty, such as in `?{@choice[,--verbose]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct ChoiceParameter {
    pub options: Vec<String>,
}

impl FromStr for ChoiceParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let options = s
            .strip_prefix("?{")
            .and_then(|s| s.strip_suffix('}'))
            .and_then(|s| s.trim().strip_prefix("@choice"))
            .ok_or(ParameterError::InvalidParameter)?;
        let options: Vec<String> = options
            .trim()
            .strip_prefix('[')
            .and_then(|s| s.strip_suffix(']'))
            .unwrap_or_default()
            .split(',')
            .map(|option| option.trim().to_string())
            .collect();

        if options.len() < 2 {
            return Err(ParameterError::MissingOptions);
        }
        Ok(Self { options })
    }
}

impl ChoiceParameter {
    /// Returns the user's choice, or the first option if they did not choose one
    pub fn resolve(&self, user_value: Option<&String>) -> String {
        user_value
            .filter(|v| self.options.contains(v))
            .unwrap_or(&self.options[0])
            .clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_from_str() {
        for (input, expected) in [
            ("?{@choice[dev,prod]}", vec!["dev", "prod"]),
            ("?{ @choice[ a b , c ] }", vec!["a b", "c"]),
            ("?{@choice[,--verbose]}", vec!["", "--verbose"]),
            ("?{@choice[a[0],b]}", vec!["a[0]", "b"]),
        ] {
            let choice = ChoiceParameter::from_str(input).unwrap();
            assert_eq!(choice.options, expected, "{input}");
        }
    }

    #[test]
    fn test_from_str_errors() {
        for input in [
            "?{@choice}",
            "?{@choice[]}",
            "?{@choice[a]}",
            "?{@choice[a,b}",
        ] {
            assert!(
                matches!(
                    ChoiceParameter::from_str(input),
                    Err(ParameterError::MissingOptions)
                ),
                "{input}"
            );
        }
        for input in ["?{}", "?{choice[a,b]}", "?{@int}"] {
            assert!(
                matches!(
                    ChoiceParameter::from_str(input),
                    Err(ParameterError::InvalidParameter)
                ),
                "{input}"
            );
        }
    }

    #[test]
    fn test_resolve() {
        let choice = ChoiceParameter::from_str("?{@choice[a,,b]}").unwrap();
        for (value, expected) in [
            (Some("b"), "b"),
            (Some(""), ""),
            (Some("c"), "a"),
            (None, "a"),
        ] {
            let value = value.map(str::to_string);
            assert_eq!(choice.resolve(value.as_ref()), expected);
        }
    }
}
