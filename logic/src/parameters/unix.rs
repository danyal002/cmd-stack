use chrono::{DateTime, Local};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::{ParameterError, arguments::arguments};

/// The time since 1970 in seconds or milliseconds. ex. `?{@unix}` or `?{@unix[ms]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct UnixParameter {
    pub milliseconds: bool,
}

impl FromStr for UnixParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match arguments(s, "@unix")? {
            None | Some("s") => Ok(Self {
                milliseconds: false,
            }),
            Some("ms") => Ok(Self { milliseconds: true }),
            Some(_) => Err(ParameterError::InvalidParameter),
        }
    }
}

impl UnixParameter {
    pub fn generate_value(&self, now: DateTime<Local>) -> String {
        if self.milliseconds {
            now.timestamp_millis().to_string()
        } else {
            now.timestamp().to_string()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_value() {
        let now = DateTime::from_timestamp_millis(1_798_574_645_123)
            .unwrap()
            .with_timezone(&Local);
        for (parameter, expected) in [
            ("?{@unix}", "1798574645"),
            ("?{@unix[s]}", "1798574645"),
            ("?{@unix[ ms ]}", "1798574645123"),
        ] {
            let unix = UnixParameter::from_str(parameter).unwrap();
            assert_eq!(unix.generate_value(now), expected);
        }
        assert!(UnixParameter::from_str("?{@unix[ns]}").is_err());
    }
}
