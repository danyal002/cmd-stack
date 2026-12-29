use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::ParameterError;

/// Names which cannot be used as a default value or to name a parameter. "boolean" is not a parameter type, but is
/// reserved because it was one before `@{bool}`, and is most likely a mistake
pub(super) const RESERVED_NAMES: [&str; 5] = ["string", "int", "bool", "boolean", "uuid"];

/// A parameter filled in by the user which falls back to a default value. ex. `@{hello}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct DefaultParameter {
    pub value: String,
}

impl FromStr for DefaultParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let value = s
            .strip_prefix("@{")
            .and_then(|s| s.strip_suffix('}'))
            .map(str::trim)
            .ok_or(ParameterError::InvalidParameter)?;

        // Reject malformed typed parameters, such as `@{int[5,1]}`, instead of
        // silently treating them as default values
        let name = value.split('[').next().unwrap_or_default().trim();
        if value.is_empty() || RESERVED_NAMES.contains(&name) {
            return Err(ParameterError::InvalidParameter);
        }

        Ok(Self {
            value: value.to_string(),
        })
    }
}

impl DefaultParameter {
    /// Returns the user's value, or the default if they left it empty
    pub fn resolve(&self, user_value: Option<&String>) -> String {
        user_value
            .filter(|v| !v.is_empty())
            .unwrap_or(&self.value)
            .clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_from_str() {
        for (input, expected) in [
            ("@{hello}", "hello"),
            ("@{ hello world }", "hello world"),
            ("@{8080}", "8080"),
            ("@{internal}", "internal"),
            ("@{https://example.com/a?b=c}", "https://example.com/a?b=c"),
        ] {
            assert_eq!(DefaultParameter::from_str(input).unwrap().value, expected);
        }
    }

    #[test]
    fn test_from_str_errors() {
        for input in [
            "@{}",
            "@{  }",
            "@{int[5,1]}",
            "@{string[a]}",
            "@{uuid[3,4]}",
            "@{boolean}",
        ] {
            assert!(DefaultParameter::from_str(input).is_err(), "{input}");
        }
    }
}
