use chrono::{DateTime, Local, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::{ParameterError, arguments::arguments};

/// The current time including its time zone, as used by ISO 8601 and the `timestamptz` type of
/// Postgres. ex. `?{@timestamp}` or `?{@timestamp[utc]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct TimestampParameter {
    pub utc: bool,
}

impl FromStr for TimestampParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        match arguments(s, "@timestamp")? {
            None => Ok(Self { utc: false }),
            Some(zone) if zone.eq_ignore_ascii_case("utc") => Ok(Self { utc: true }),
            Some(_) => Err(ParameterError::InvalidParameter),
        }
    }
}

impl TimestampParameter {
    pub fn generate_value(&self, now: DateTime<Local>) -> String {
        if self.utc {
            now.with_timezone(&Utc)
                .to_rfc3339_opts(SecondsFormat::Secs, true)
        } else {
            now.to_rfc3339_opts(SecondsFormat::Secs, false)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_generate_value() {
        let now = Local::now();
        let value = |s: &str| TimestampParameter::from_str(s).unwrap().generate_value(now);

        let local = value("?{@timestamp}");
        assert_eq!(local.len(), "2026-12-29T15:04:05-05:00".len());
        let utc = value("?{@timestamp[UTC]}");
        assert_eq!(utc.len(), "2026-12-29T20:04:05Z".len());
        for value in [local, utc] {
            let parsed = DateTime::parse_from_rfc3339(&value).unwrap();
            assert_eq!(parsed.timestamp(), now.timestamp());
        }
    }

    #[test]
    fn test_from_str_errors() {
        for input in ["?{@timestamp[]}", "?{@timestamp[est]}", "?{timestamp}"] {
            assert!(TimestampParameter::from_str(input).is_err(), "{input}");
        }
    }
}
