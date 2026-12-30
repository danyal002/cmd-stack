use std::str::FromStr;

use super::ParameterError;

/// Returns the text within the brackets of a type, or None if it does not have any.
///
/// ex. `1,5` for `?{@int[1,5]}`, if the type is `@int`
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

/// Parses arguments such as `1,5`, and checks that the first number is not larger
pub(super) fn parse_range<T: FromStr + PartialOrd + ToString>(
    arguments: &str,
) -> Result<(T, T), ParameterError> {
    let parse = |number: &str| {
        let number = number.trim();
        let digits = number.strip_prefix('-').unwrap_or(number);
        if digits.is_empty() || !digits.chars().all(|c| c.is_ascii_digit()) {
            return Err(ParameterError::InvalidParameter);
        }
        // The number is too large or small for the type
        number.parse().map_err(|_| {
            ParameterError::TypeParsing(std::any::type_name::<T>().to_string(), number.to_string())
        })
    };
    let (min, max) = arguments
        .split_once(',')
        .ok_or(ParameterError::InvalidParameter)?;
    let (min, max): (T, T) = (parse(min)?, parse(max)?);
    if min > max {
        return Err(ParameterError::InvalidMinMax(
            min.to_string(),
            max.to_string(),
        ));
    }
    Ok((min, max))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_arguments() {
        for (input, expected) in [
            ("?{@int}", Some(None)),
            ("?{ @int }", Some(None)),
            ("?{@int[]}", Some(Some(""))),
            ("?{ @int [ 1, 5 ] }", Some(Some("1, 5"))),
            ("?{@int[1}", None),
            ("?{@integer}", None),
            ("?{int}", None),
        ] {
            assert_eq!(arguments(input, "@int").ok(), expected, "{input}");
        }
    }

    #[test]
    fn test_parse_range() {
        assert_eq!(parse_range::<i32>(" -5 , 5 ").unwrap(), (-5, 5));
        for input in ["", "1", "1,", ",1", "a,b", "1,2,3", "2,1", "1,99999999999"] {
            assert!(parse_range::<i32>(input).is_err(), "{input}");
        }
        assert!(parse_range::<u32>("-1,1").is_err());
    }
}
