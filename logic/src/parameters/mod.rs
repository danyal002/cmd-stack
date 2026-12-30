use populator::RandomNumberGenerator;
use thiserror::Error;

use crate::config::Config;

pub mod analysis;
mod arguments;
pub mod blank;
pub mod boolean;
pub mod choice;
pub mod date;
pub mod default;
pub mod int;
pub(crate) mod named;
pub mod parser;
pub mod populator;
pub mod port;
pub mod string;
pub mod timestamp;
pub(crate) mod tokenizer;
pub mod unix;
pub mod uuid;
pub mod words;

pub trait FromStrWithConfig: Sized {
    fn from_str(s: &str, config: &Config) -> Result<Self, ParameterError>;
}

pub trait GenerateRandomValues {
    fn generate_random_value(&self, rng: &mut dyn RandomNumberGenerator) -> String;
}

#[derive(Error, Debug)]
pub enum ParameterError {
    #[error("Failed to parse into {0} type from string value {1}")]
    TypeParsing(String, String),
    #[error("This is not a valid parameter")]
    InvalidParameter,
    #[error("`{0}` is defined more than once with different values")]
    ConflictingDefinitions(String),
    #[error("Invalid regex pattern: {0} Error: {1}")]
    InvalidRegex(String, String),
    #[error("Add at least two options, such as `@choice[a,b]`")]
    MissingOptions,
    #[error("`{0}` is not a date format, such as `YYYY-MM-DD` or `HH:MM:SS`")]
    InvalidDateFormat(String),
    #[error("`{0}` is not a port. Use numbers from 1 to 65535")]
    InvalidPort(String),
    #[error("The number of words has to be from 1 to {0}")]
    InvalidWordCount(usize),
    #[error("The minimum ({0}) is larger than the maximum ({1})")]
    InvalidMinMax(String, String),
    #[error("Failed to fill in blank parameters: {0} value(s) provided, needed {1} value(s)")]
    MissingBlankParamValues(String, String),
    #[error("Failed to fill in parameters: {0} value(s) provided, needed {1} value(s)")]
    MissingParamValues(String, String),
}
