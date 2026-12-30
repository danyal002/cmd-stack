use serde::{Deserialize, Serialize};

use crate::config::Config;

use super::{
    FromStrWithConfig, GenerateRandomValues, ParameterError,
    arguments::{arguments, parse_range},
    populator::RandomNumberGenerator,
};

#[derive(Serialize, Deserialize, Debug)]
pub struct StringParameter {
    min: u32,
    max: u32,
}

impl Default for StringParameter {
    fn default() -> Self {
        StringParameter { min: 5, max: 10 }
    }
}

impl FromStrWithConfig for StringParameter {
    fn from_str(s: &str, config: &Config) -> Result<Self, ParameterError> {
        let (min, max) = match arguments(s, "@string")? {
            Some(range) => parse_range(range)?,
            None => (
                config.param_string_length_min,
                config.param_string_length_max,
            ),
        };
        if min > max {
            return Err(ParameterError::InvalidMinMax(
                min.to_string(),
                max.to_string(),
            ));
        }
        Ok(Self { min, max })
    }
}

impl GenerateRandomValues for StringParameter {
    fn generate_random_value(&self, rng: &mut dyn RandomNumberGenerator) -> String {
        let charset: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

        let length = rng.generate_range(self.min as i32, self.max as i32) as usize;

        assert!(!charset.is_empty());

        let random_string: String = (0..length)
            .map(|_| {
                let idx = rng.generate_range(0, (charset.len() - 1) as i32);
                charset[idx as usize] as char
            })
            .collect();
        random_string
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        Config,
        parameters::{FromStrWithConfig, string::StringParameter},
    };

    #[test]
    fn test_from_str_no_params() {
        let ret = StringParameter::from_str("?{@string}", &Config::default());
        assert!(ret.is_ok());
        let param = ret.unwrap();
        assert_eq!(param.min, 5);
        assert_eq!(param.max, 10);
    }

    #[test]
    fn test_from_str_params() {
        let ret = StringParameter::from_str("?{ @string[ 99, 100 ] }", &Config::default());
        assert!(ret.is_ok());
        let param = ret.unwrap();
        assert_eq!(param.min, 99);
        assert_eq!(param.max, 100);

        let ret = StringParameter::from_str("?{@string[0, 0]}", &Config::default());
        assert!(ret.is_ok());
        let param = ret.unwrap();
        assert_eq!(param.min, 0);
        assert_eq!(param.max, 0);
    }

    #[test]
    fn test_from_str_errors() {
        // Min and max swapped
        let ret = StringParameter::from_str("?{@string[1, 0]}", &Config::default());
        assert!(ret.is_err());

        // Max missing
        let ret = StringParameter::from_str("?{@string[1, ]}", &Config::default());
        assert!(ret.is_err());

        // Min missing
        let ret = StringParameter::from_str("?{@string[, 1]}", &Config::default());
        assert!(ret.is_err());

        // Min and max missing
        let ret = StringParameter::from_str("?{@string[, ]}", &Config::default());
        assert!(ret.is_err());

        // Bracket missing
        let ret = StringParameter::from_str("?{@string[0, 1}", &Config::default());
        assert!(ret.is_err());

        // Incorrect type
        let ret = StringParameter::from_str("?{@int[0, 1]}", &Config::default());
        assert!(ret.is_err());
    }
}
