use chrono::{DateTime, Datelike, Local, NaiveDateTime, Timelike, Utc};
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::{ParameterError, arguments::arguments};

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

        let has_units = parse_format(format)?
            .iter()
            .any(|part| matches!(part, Part::Unit(_)));
        if !has_units {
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
            .unwrap_or_default()
            .iter()
            .map(|part| match part {
                Part::Unit(unit) => unit.format(&time),
                Part::Text(c) => c.to_string(),
            })
            .collect()
    }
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
const UNITS: [(&str, Unit); 12] = [
    ("YYYY", Unit::Year),
    ("yyyy", Unit::Year),
    ("YY", Unit::ShortYear),
    ("yy", Unit::ShortYear),
    ("MM", Unit::Month),
    ("DD", Unit::Day),
    ("dd", Unit::Day),
    ("HH", Unit::Hour),
    ("hh", Unit::Hour),
    ("mm", Unit::Minute),
    ("SSS", Unit::Millisecond),
    ("SS", Unit::Second),
];

/// Splits a format into units, and text which is used as is.
///
/// Returns an error for text which looks like a unit but is not one, such as `MMM`.
fn parse_format(format: &str) -> Result<Vec<Part>, ParameterError> {
    let mut parts = Vec::new();
    let mut rest = format;
    while let Some(c) = rest.chars().next() {
        let unit = UNITS
            .iter()
            .find(|(text, _)| rest.starts_with(text) || rest.starts_with(&seconds(text)));
        let length = unit.map_or(c.len_utf8(), |(text, _)| text.len());
        parts.push(unit.map_or(Part::Text(c), |(_, unit)| Part::Unit(*unit)));
        rest = &rest[length..];
    }

    // `T` and `Z` are also next to units in ISO 8601
    for word in format.split(|c: char| !c.is_alphabetic() || c == 'T' || c == 'Z') {
        let is_unit = !word.is_empty() && word.chars().all(|c| "YyMmDdHhSs".contains(c));
        if is_unit && !is_only_units(word) {
            return Err(ParameterError::InvalidDateFormat(word.to_string()));
        }
    }

    resolve_months(&mut parts);
    Ok(parts)
}

/// Seconds can also be lowercase. The other units have to be listed, since `mm` is not `MM`
fn seconds(unit: &str) -> String {
    unit.replace('S', "s")
}

fn is_only_units(mut word: &str) -> bool {
    while !word.is_empty() {
        let Some((text, _)) = UNITS
            .iter()
            .find(|(text, _)| word.starts_with(text) || word.starts_with(&seconds(text)))
        else {
            return false;
        };
        word = &word[text.len()..];
    }
    true
}

/// Decides whether each `MM` and `mm` is a month or a minute, since both are used for either.
///
/// This depends on the closest unit. It is a minute after an hour or before a second, as in
/// `HH:MM:SS`, and a month next to a year or day, as in `yyyy-mm-dd`.
fn resolve_months(parts: &mut [Part]) {
    let units: Vec<(usize, Unit)> = parts
        .iter()
        .enumerate()
        .filter_map(|(i, part)| match part {
            Part::Unit(unit) => Some((i, *unit)),
            Part::Text(_) => None,
        })
        .collect();

    // How closely two units belong together. ex. `HH:MM` more than `HH MM`
    let closeness = |from: usize, to: usize| {
        let between = &parts[from + 1..to];
        let has_space = between
            .iter()
            .any(|part| matches!(part, Part::Text(c) if c.is_whitespace()));
        match (between.is_empty(), has_space) {
            (true, _) => 3,
            (_, false) => 2,
            (_, true) => 1,
        }
    };

    let mut resolved = Vec::new();
    for (position, &(i, unit)) in units.iter().enumerate() {
        if !matches!(unit, Unit::Month | Unit::Minute) {
            continue;
        }
        let previous = position.checked_sub(1).map(|p| units[p]);
        let next = units.get(position + 1).copied();

        let (mut time, mut date) = (0, 0);
        if let Some((from, unit)) = previous {
            match unit {
                Unit::Hour => time = time.max(closeness(from, i)),
                Unit::Year | Unit::ShortYear | Unit::Day => date = date.max(closeness(from, i)),
                _ => (),
            }
        }
        if let Some((to, unit)) = next {
            match unit {
                Unit::Second => time = time.max(closeness(i, to)),
                Unit::Year | Unit::ShortYear | Unit::Day => date = date.max(closeness(i, to)),
                _ => (),
            }
        }
        if time > 0 && time >= date {
            resolved.push((i, Unit::Minute));
        } else if date > 0 {
            resolved.push((i, Unit::Month));
        }
    }
    for (i, unit) in resolved {
        parts[i] = Part::Unit(unit);
    }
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
            // Lowercase
            ("?{@date[yyyy-mm-dd]}", "2026-03-09"),
            ("?{@date[dd/mm/yy hh:mm:ss]}", "09/03/26 14:05:07"),
            ("?{@date[mm]}", "05"),
            ("?{@date[MM]}", "03"),
            // Months and minutes next to both kinds of units
            ("?{@date[HH MM/DD]}", "14 03/09"),
            ("?{@date[HH:MM DD/MM]}", "14:05 09/03"),
            ("?{@date[MM/DD HH:MM]}", "03/09 14:05"),
            ("?{@date[YYYYMMDDHHMMSS]}", "20260309140507"),
            ("?{@date[YYYY-MM-DDTHH:MM:SSZ]}", "2026-03-09T14:05:07Z"),
            ("?{@date[YYYY-MM-DD at HH:MM]}", "2026-03-09 at 14:05"),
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
        for input in [
            "?{@date[]}",
            "?{@date[hello]}",
            "?{@date[, utc]}",
            "?{@date[DD MMM YYYY]}",
            "?{@date[YYY]}",
            "?{@date[D/M/YYYY]}",
            "?{@date[HH:MM:S]}",
        ] {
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
