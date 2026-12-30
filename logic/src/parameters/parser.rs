use chrono::Local;
use serde::{Deserialize, Serialize};
use std::str::FromStr;

use super::{
    FromStrWithConfig, GenerateRandomValues, ParameterError,
    blank::BlankParameter,
    boolean::BooleanParameter,
    choice::ChoiceParameter,
    date::DateParameter,
    default::DefaultParameter,
    int::IntParameter,
    named::Definitions,
    populator::RandomNumberGenerator,
    port::PortParameter,
    string::StringParameter,
    timestamp::TimestampParameter,
    tokenizer::{Token, tokenize},
    unix::UnixParameter,
    uuid::UuidParameter,
    words::WordsParameter,
};
use crate::Logic;

#[derive(Serialize, Deserialize, Debug)]
#[serde(tag = "type", content = "data")]
pub enum SerializableParameter {
    Int(IntParameter),
    String(StringParameter),
    Boolean(BooleanParameter),
    Blank,
    Default(DefaultParameter),
    Choice(ChoiceParameter),
    Uuid(UuidParameter),
    Date(DateParameter),
    Timestamp(TimestampParameter),
    Unix(UnixParameter),
    Port(PortParameter),
    Words(WordsParameter),
}

impl SerializableParameter {
    /// Whether the user is asked to provide a value for this parameter
    pub fn is_user_provided(&self) -> bool {
        matches!(self, Self::Blank | Self::Default(_) | Self::Choice(_))
    }
}

#[derive(Serialize, Deserialize, Debug)]
pub struct Parameter {
    /// The name is None for parameters which are only used once. ex. `?{hello}`
    pub name: Option<String>,
    #[serde(flatten)]
    pub kind: SerializableParameter,
}

/// A command split into its parameters and the text around them
#[derive(Debug)]
pub struct ParsedCommand {
    /// The text before, between and after the places where parameters are used
    pub(super) text: Vec<String>,
    /// The parameter used in each gap between the text, as an index into `parameters`
    pub(super) gaps: Vec<usize>,
    /// Named parameters are only included once, regardless of how often they are used
    pub parameters: Vec<Parameter>,
}

impl ParsedCommand {
    /// Builds the command using a value for each of the `parameters`
    pub fn fill(&self, values: &[String]) -> Result<FilledCommand, ParameterError> {
        if self.parameters.len() != values.len() {
            return Err(ParameterError::MissingParamValues(
                values.len().to_string(),
                self.parameters.len().to_string(),
            ));
        }

        let mut filled = FilledCommand {
            command: String::new(),
            values: Vec::new(),
        };
        let mut position = 0;
        for (i, text) in self.text.iter().enumerate() {
            filled.command.push_str(text);
            position += text.encode_utf16().count();

            if let Some(&parameter) = self.gaps.get(i) {
                let from = position;
                filled.command.push_str(&values[parameter]);
                position += values[parameter].encode_utf16().count();
                filled.values.push(FilledValue {
                    from,
                    to: position,
                    parameter,
                });
            }
        }
        Ok(filled)
    }
}

/// A command where the parameters have been replaced by values
#[derive(Serialize, Debug, PartialEq)]
pub struct FilledCommand {
    pub command: String,
    pub values: Vec<FilledValue>,
}

/// The position of a value in a command, in UTF-16 code units since these are used by JavaScript
#[derive(Serialize, Debug, PartialEq)]
pub struct FilledValue {
    pub from: usize,
    pub to: usize,
    /// The index of the parameter that the value is for
    pub parameter: usize,
}

impl GenerateRandomValues for SerializableParameter {
    fn generate_random_value(&self, rng: &mut dyn RandomNumberGenerator) -> String {
        match self {
            SerializableParameter::Int(param) => param.generate_random_value(rng),
            SerializableParameter::String(param) => param.generate_random_value(rng),
            SerializableParameter::Boolean(param) => param.generate_random_value(rng),
            SerializableParameter::Uuid(param) => param.generate_random_value(),
            SerializableParameter::Date(param) => param.generate_value(Local::now()),
            SerializableParameter::Timestamp(param) => param.generate_value(Local::now()),
            SerializableParameter::Unix(param) => param.generate_value(Local::now()),
            SerializableParameter::Port(param) => param.generate_value(rng, &[]),
            SerializableParameter::Words(param) => param.generate_random_value(rng),
            SerializableParameter::Blank => String::new(),
            SerializableParameter::Default(param) => param.value.clone(),
            SerializableParameter::Choice(param) => param.resolve(None),
        }
    }
}

impl Logic {
    pub fn parse_parameters(&self, command: &str) -> Result<ParsedCommand, ParameterError> {
        let tokens = tokenize(command);
        let definitions = Definitions::new(&tokens);
        definitions.validate(&tokens)?;

        let mut parameters: Vec<Parameter> = Vec::new();
        let mut gaps = Vec::new();
        let mut text = vec![String::new()];

        for token in tokens {
            let parameter = match token {
                Token::Text(s) | Token::Escaped(s) => {
                    text.last_mut().unwrap().push_str(s);
                    continue;
                }
                Token::Parameter(s) => s,
            };
            let (name, unnamed_parameter) = definitions.resolve(parameter);

            let existing = parameters
                .iter()
                .position(|p| name.is_some() && p.name.as_deref() == name);
            gaps.push(existing.unwrap_or(parameters.len()));
            if existing.is_none() {
                parameters.push(Parameter {
                    name: name.map(str::to_string),
                    kind: self.parse_parameter(unnamed_parameter)?,
                });
            }
            text.push(String::new());
        }

        Ok(ParsedCommand {
            text,
            gaps,
            parameters,
        })
    }

    pub(crate) fn parse_parameter(
        &self,
        s: String,
    ) -> Result<SerializableParameter, ParameterError> {
        if BlankParameter::from_str(&s).is_ok() {
            return Ok(SerializableParameter::Blank);
        }

        match StringParameter::from_str(&s, &self.config) {
            Ok(string_param) => return Ok(SerializableParameter::String(string_param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match IntParameter::from_str(&s, &self.config) {
            Ok(int_param) => return Ok(SerializableParameter::Int(int_param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        if let Ok(bool_param) = BooleanParameter::from_str(&s) {
            return Ok(SerializableParameter::Boolean(bool_param));
        }

        if let Ok(uuid_param) = UuidParameter::from_str(&s) {
            return Ok(SerializableParameter::Uuid(uuid_param));
        }

        match ChoiceParameter::from_str(&s) {
            Ok(choice_param) => return Ok(SerializableParameter::Choice(choice_param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match DateParameter::from_str(&s) {
            Ok(param) => return Ok(SerializableParameter::Date(param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match TimestampParameter::from_str(&s) {
            Ok(param) => return Ok(SerializableParameter::Timestamp(param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match UnixParameter::from_str(&s) {
            Ok(param) => return Ok(SerializableParameter::Unix(param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match PortParameter::from_str(&s) {
            Ok(param) => return Ok(SerializableParameter::Port(param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        match WordsParameter::from_str(&s) {
            Ok(param) => return Ok(SerializableParameter::Words(param)),
            Err(ParameterError::InvalidParameter) => (), // It may be another type
            Err(e) => return Err(e),
        }

        // Anything that is not a parameter type is a default value
        DefaultParameter::from_str(&s).map(SerializableParameter::Default)
    }
}

#[cfg(test)]
mod tests {
    use crate::{
        Logic,
        parameters::parser::{ParsedCommand, SerializableParameter},
    };

    #[test]
    fn test_parse_parameters_no_parameter() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameters("cmd @ @email @wadsf @test {} @");
        assert!(ret.is_ok());
        let ParsedCommand {
            text, parameters, ..
        } = ret.unwrap();
        assert_eq!(parameters.len(), 0);
        assert_eq!(text, vec!["cmd @ @email @wadsf @test {} @".to_string()]);
    }

    #[test]
    fn test_parse_parameters() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameters("cmd ?{@bool} ?{@int} ?{@string} ?{}");
        assert!(ret.is_ok());
        let ParsedCommand {
            text, parameters, ..
        } = ret.unwrap();
        assert_eq!(parameters.len(), 4);
        assert!(matches!(
            parameters[0].kind,
            SerializableParameter::Boolean(_)
        ));
        assert!(matches!(parameters[1].kind, SerializableParameter::Int(_)));
        assert!(matches!(
            parameters[2].kind,
            SerializableParameter::String(_)
        ));
        assert!(matches!(parameters[3].kind, SerializableParameter::Blank));
        assert_eq!(
            text,
            vec![
                "cmd ".to_string(),
                " ".to_string(),
                " ".to_string(),
                " ".to_string(),
                "".to_string()
            ]
        );
    }

    #[test]
    fn test_parse_parameter_blank() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameter("?{}".to_string());
        assert!(ret.is_ok());
        assert!(matches!(ret.unwrap(), SerializableParameter::Blank));
    }

    #[test]
    fn test_parse_parameter_int() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameter("?{@int}".to_string());
        assert!(ret.is_ok());
        assert!(matches!(ret.unwrap(), SerializableParameter::Int(_)));
    }

    #[test]
    fn test_parse_parameter_string() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameter("?{@string}".to_string());
        assert!(ret.is_ok());
        assert!(matches!(ret.unwrap(), SerializableParameter::String(_)));
    }

    #[test]
    fn test_parse_parameter_boolean() {
        let logic = Logic::try_default().unwrap();

        let ret = logic.parse_parameter("?{@bool}".to_string());
        assert!(ret.is_ok());
        assert!(matches!(ret.unwrap(), SerializableParameter::Boolean(_)));
    }
}
