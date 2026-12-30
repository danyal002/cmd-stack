use populator::RandomNumberGenerator;
use thiserror::Error;

use crate::config::Config;

pub mod analysis;
pub mod blank;
pub mod boolean;
pub mod choice;
pub mod default;
pub mod int;
pub(crate) mod named;
pub mod parser;
pub mod populator;
pub mod string;
pub(crate) mod tokenizer;
pub mod uuid;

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
    #[error("The minimum ({0}) is larger than the maximum ({1})")]
    InvalidMinMax(String, String),
    #[error("Failed to fill in blank parameters: {0} value(s) provided, needed {1} value(s)")]
    MissingBlankParamValues(String, String),
    #[error("Failed to fill in parameters: {0} value(s) provided, needed {1} value(s)")]
    MissingParamValues(String, String),
}
