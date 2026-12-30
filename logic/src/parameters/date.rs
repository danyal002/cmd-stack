use chrono::{DateTime, Datelike, Local, NaiveDateTime, Timelike, Utc};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::ParameterError;

const DEFAULT_FORMAT: &str = "YYYY-MM-DD";

/// The current date or time in a format. ex. `?{@date}` or `?{@date[HH:MM:SS, utc]}`
#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct DateParameter {
    pub format: String,
    pub utc: bool,
}

impl FromStr for DateParameter {
    type Err = ParameterError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let (mut format, mut utc) = match arguments(s, "@date")? {
            None => (DEFAULT_FORMAT, false),
            Some(arguments) => split_utc(arguments),
        };
        // Only the time zone was provided
        if format.eq_ignore_ascii_case("utc") {
            (format, utc) = (DEFAULT_FORMAT, true);
        }

        if !parse_format(format)
            .iter()
            .any(|p| matches!(p, Part::Unit(_)))
        {
            return Err(ParameterError::InvalidDateFormat(format.to_string()));
        }
        Ok(Self {
            format: format.to_string(),
            utc,
        })
    }
}

impl DateParameter {
    pub fn generate_value(&self, now: DateTime<Local>) -> String {
        let time = if self.utc {
            now.with_timezone(&Utc).naive_utc()
        } else {
            now.naive_local()
        };
        parse_format(&self.format)
            .iter()
            .map(|part| match part {
                Part::Unit(unit) => unit.format(&time),
                Part::Text(c) => c.to_string(),
            })
            .collect()
    }
}

/// Returns the text within the brackets of a type, or None if it does not have any
pub(super) fn arguments<'a>(
    parameter: &'a str,
    type_name: &str,
) -> Result<Option<&'a str>, ParameterError> {
    let rest = parameter
        .strip_prefix("?{")
        .and_then(|s| s.strip_suffix('}'))
        .and_then(|s| s.trim().strip_prefix(type_name))
        .ok_or(ParameterError::InvalidParameter)?
        .trim();
    if rest.is_empty() {
        return Ok(None);
    }
    rest.strip_prefix('[')
        .and_then(|s| s.strip_suffix(']'))
        .map(|s| Some(s.trim()))
        .ok_or(ParameterError::InvalidParameter)
}

fn split_utc(arguments: &str) -> (&str, bool) {
    match arguments.rsplit_once(',') {
        Some((format, zone)) if zone.trim().eq_ignore_ascii_case("utc") => (format.trim(), true),
        _ => (arguments, false),
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Unit {
    Year,
    ShortYear,
    Month,
    Day,
    Hour,
    Minute,
    Second,
    Millisecond,
}

impl Unit {
    fn format(self, time: &NaiveDateTime) -> String {
        match self {
            Unit::Year => format!("{:04}", time.year()),
            Unit::ShortYear => format!("{:02}", time.year() % 100),
            Unit::Month => format!("{:02}", time.month()),
            Unit::Day => format!("{:02}", time.day()),
            Unit::Hour => format!("{:02}", time.hour()),
            Unit::Minute => format!("{:02}", time.minute()),
            Unit::Second => format!("{:02}", time.second()),
            Unit::Millisecond => format!("{:03}", time.and_utc().timestamp_subsec_millis()),
        }
    }
}

#[derive(Debug, PartialEq)]
enum Part {
    Unit(Unit),
    Text(char),
}

/// Longer units come first, since some start with the same letters as others
const UNITS: [(&str, Unit); 11] = [
    ("YYYY", Unit::Year),
    ("yyyy", Unit::Year),
    ("YY", Unit::ShortYear),
    ("MM", Unit::Month),
    ("DD", Unit::Day),
    ("dd", Unit::Day),
    ("HH", Unit::Hour),
    ("mm", Unit::Minute),
    ("SSS", Unit::Millisecond),
    ("SS", Unit::Second),
    ("ss", Unit::Second),
];

/// Anything that is not a unit is used as is.
///
/// `MM` is often used for both months and minutes. It is a minute if it comes after the hour or
/// before the second, as in `HH:MM:SS`, and otherwise a month.
fn parse_format(mut format: &str) -> Vec<Part> {
    let mut parts = Vec::new();
    while let Some(c) = format.chars().next() {
        let unit = UNITS.iter().find(|(text, _)| format.starts_with(text));
        let length = unit.map_or(c.len_utf8(), |(text, _)| text.len());
        parts.push(unit.map_or(Part::Text(c), |(_, unit)| Part::Unit(*unit)));
        format = &format[length..];
    }

    let units: Vec<(usize, Unit)> = parts
        .iter()
        .enumerate()
        .filter_map(|(i, part)| match part {
            Part::Unit(unit) => Some((i, *unit)),
            Part::Text(_) => None,
        })
        .collect();
    for (position, (i, unit)) in units.iter().enumerate() {
        let is_after_hour = position > 0 && units[position - 1].1 == Unit::Hour;
        let is_before_second = matches!(units.get(position + 1), Some((_, Unit::Second)));
        if *unit == Unit::Month && (is_after_hour || is_before_second) {
            parts[*i] = Part::Unit(Unit::Minute);
        }
    }
    parts
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn format(parameter: &str) -> String {
        let now = Local.with_ymd_and_hms(2026, 3, 9, 14, 5, 7).unwrap()
            + chrono::TimeDelta::milliseconds(42);
        DateParameter::from_str(parameter)
            .unwrap()
            .generate_value(now)
    }

    #[test]
    fn test_formats() {
        for (parameter, expected) in [
            ("?{@date}", "2026-03-09"),
            ("?{ @date[ DD/MM/YY ] }", "09/03/26"),
            ("?{@date[HH:MM:SS]}", "14:05:07"),
            ("?{@date[HH:mm:ss.SSS]}", "14:05:07.042"),
            ("?{@date[YYYYMMDD-HHMMSS]}", "20260309-140507"),
            ("?{@date[YYYY-MM-DDTHH:MM]}", "2026-03-09T14:05"),
            ("?{@date[MM:SS]}", "05:07"),
            ("?{@date[MM-DD HH]}", "03-09 14"),
            ("?{@date[HH, DD]}", "14, 09"),
            ("?{@date[é YYYY]}", "é 2026"),
        ] {
            assert_eq!(format(parameter), expected, "{parameter}");
        }
    }

    #[test]
    fn test_utc() {
        let now = Local::now();
        let expected = now.with_timezone(&Utc);
        for (parameter, format) in [
            ("?{@date[utc]}", "%Y-%m-%d"),
            ("?{@date[YYYY-MM-DD HH:MM:SS, UTC]}", "%Y-%m-%d %H:%M:%S"),
        ] {
            let date = DateParameter::from_str(parameter).unwrap();
            assert!(date.utc);
            assert_eq!(
                date.generate_value(now),
                expected.format(format).to_string()
            );
        }
    }

    #[test]
    fn test_from_str_errors() {
        for input in ["?{@date[]}", "?{@date[hello]}", "?{@date[, utc]}"] {
            assert!(
                matches!(
                    DateParameter::from_str(input),
                    Err(ParameterError::InvalidDateFormat(_))
                ),
                "{input}"
            );
        }
        for input in ["?{date}", "?{@dates}", "?{@date[YYYY}", "?{@int}"] {
            assert!(
                matches!(
                    DateParameter::from_str(input),
                    Err(ParameterError::InvalidParameter)
                ),
                "{input}"
            );
        }
    }
}
