use chrono::Local;
use rand::{RngExt, rngs::ThreadRng};

use super::{
    GenerateRandomValues, ParameterError,
    parser::{ParsedCommand, SerializableParameter},
    port::is_free,
};
use crate::Logic;

pub trait RandomNumberGenerator {
    fn generate_range(&mut self, low: i32, high: i32) -> i32;
}

impl RandomNumberGenerator for ThreadRng {
    fn generate_range(&mut self, low: i32, high: i32) -> i32 {
        self.random_range(low..=high)
    }
}

impl Logic {
    pub fn populate_parameters(
        &self,
        command: &ParsedCommand,
        blank_parameter_values: Vec<String>,
        rng: Option<Box<dyn RandomNumberGenerator>>,
    ) -> Result<(String, Vec<String>), ParameterError> {
        let mut rng = if let Some(rng) = rng {
            rng
        } else {
            Box::new(ThreadRng::default())
        };

        // Every parameter uses the same moment
        let now = Local::now();
        let mut generated_parameters = Vec::new();
        let mut blank_parameters_used_index = 0;

        for parameter in &command.parameters {
            let generated_value = match &parameter.kind {
                SerializableParameter::Blank => {
                    let user_val = blank_parameter_values
                        .get(blank_parameters_used_index)
                        .ok_or_else(|| {
                            let total_blank_params_needed = command
                                .parameters
                                .iter()
                                .filter(|p| p.kind.is_user_provided())
                                .count();
                            ParameterError::MissingBlankParamValues(
                                blank_parameter_values.len().to_string(),
                                total_blank_params_needed.to_string(),
                            )
                        })?;
                    blank_parameters_used_index += 1;
                    user_val.clone()
                }
                SerializableParameter::Default(param) => {
                    let user_val = blank_parameter_values.get(blank_parameters_used_index);
                    blank_parameters_used_index += 1;
                    param.resolve(user_val)
                }
                SerializableParameter::Choice(param) => {
                    let user_val = blank_parameter_values.get(blank_parameters_used_index);
                    blank_parameters_used_index += 1;
                    param.resolve(user_val)
                }
                SerializableParameter::Date(param) => param.generate_value(now),
                SerializableParameter::Timestamp(param) => param.generate_value(now),
                SerializableParameter::Unix(param) => param.generate_value(now),
                SerializableParameter::Port(param) => {
                    param.generate_value(rng.as_mut(), &generated_parameters)
                }
                kind => kind.generate_random_value(rng.as_mut()),
            };
            generated_parameters.push(generated_value);
        }

        let filled = command.fill(&generated_parameters)?;
        Ok((filled.command, generated_parameters))
    }

    /// Replaces the values of parameters which are the current time
    pub fn update_times(
        &self,
        command: &str,
        mut values: Vec<String>,
    ) -> Result<Vec<String>, ParameterError> {
        let now = Local::now();
        let parameters = self.parse_parameters(command)?.parameters;
        for (parameter, value) in parameters.iter().zip(&mut values) {
            match &parameter.kind {
                SerializableParameter::Date(param) => *value = param.generate_value(now),
                SerializableParameter::Timestamp(param) => *value = param.generate_value(now),
                SerializableParameter::Unix(param) => *value = param.generate_value(now),
                _ => (),
            }
        }
        Ok(values)
    }

    /// Replaces the values of ports which are not free anymore
    pub fn replace_used_ports(
        &self,
        command: &str,
        mut values: Vec<String>,
    ) -> Result<Vec<String>, ParameterError> {
        let parameters = self.parse_parameters(command)?.parameters;
        for (i, parameter) in parameters.iter().enumerate().take(values.len()) {
            if let SerializableParameter::Port(param) = &parameter.kind
                && !values[i].parse().is_ok_and(is_free)
            {
                values[i] = param.generate_value(&mut ThreadRng::default(), &values);
            }
        }
        Ok(values)
    }
}

#[cfg(test)]
mod tests {
    use crate::parameters::{
        RandomNumberGenerator,
        boolean::BooleanParameter,
        int::IntParameter,
        parser::{Parameter, ParsedCommand, SerializableParameter},
        string::StringParameter,
    };

    pub struct MockRng {
        values: Vec<u32>,
        index: usize,
    }

    impl MockRng {
        pub fn new(values: Vec<u32>) -> Self {
            Self { values, index: 0 }
        }
    }

    impl RandomNumberGenerator for MockRng {
        fn generate_range(&mut self, low: i32, high: i32) -> i32 {
            let value = self.values[self.index];
            self.index = (self.index + 1) % self.values.len();

            let length = high - low + 1;

            low + (value as i32 % length)
        }
    }

    fn parsed(text: Vec<String>, parameters: Vec<SerializableParameter>) -> ParsedCommand {
        ParsedCommand {
            text,
            gaps: (0..parameters.len()).collect(),
            parameters: parameters
                .into_iter()
                .map(|kind| Parameter { name: None, kind })
                .collect(),
        }
    }

    #[test]
    fn test_populate_parameters_1() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![0, 1, 2, 4]));

        let non_parameter_strs = vec![
            "red-".to_string(),
            " @nothing ".to_string(),
            " ".to_string(),
            "".to_string(),
        ];
        let parameters = vec![
            SerializableParameter::Int(IntParameter::default()),
            SerializableParameter::String(StringParameter::default()),
            SerializableParameter::Int(IntParameter::default()),
        ];

        let ret =
            logic.populate_parameters(&parsed(non_parameter_strs, parameters), vec![], Some(rng));
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(
            vec!["5".to_string(), "CEABCE".to_string(), "5".to_string()],
            generated_parameters
        );
        assert_eq!("red-5 @nothing CEABCE 5", generated_string);
    }

    #[test]
    fn test_populate_parameters_2() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![2, 3, 4, 7]));

        let non_parameter_strs = vec![
            "ls ".to_string(),
            " ".to_string(),
            " ".to_string(),
            " ".to_string(),
            "".to_string(),
        ];
        let parameters = vec![
            SerializableParameter::Int(IntParameter::default()),
            SerializableParameter::Int(IntParameter::default()),
            SerializableParameter::String(StringParameter::default()),
            SerializableParameter::Boolean(BooleanParameter::default()),
        ];

        let ret =
            logic.populate_parameters(&parsed(non_parameter_strs, parameters), vec![], Some(rng));
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(
            vec![
                "7".to_string(),
                "8".to_string(),
                "HCDEHCDEH".to_string(),
                "false".to_string()
            ],
            generated_parameters
        );
        assert_eq!("ls 7 8 HCDEHCDEH false", generated_string);
    }

    #[test]
    fn test_populate_parameters_blank_1() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![2, 0]));

        let non_parameter_strs = vec![
            "ls ".to_string(),
            " ".to_string(),
            " ".to_string(),
            " ".to_string(),
            " ".to_string(),
            "".to_string(),
        ];
        let parameters = vec![
            SerializableParameter::Blank,
            SerializableParameter::Int(IntParameter::default()),
            SerializableParameter::Blank,
            SerializableParameter::Boolean(BooleanParameter::default()),
            SerializableParameter::Blank,
        ];
        let blank_params_values = vec![
            "value1".to_string(),
            "value2".to_string(),
            "value3".to_string(),
        ];

        let ret = logic.populate_parameters(
            &parsed(non_parameter_strs, parameters),
            blank_params_values,
            Some(rng),
        );
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(
            vec![
                "value1".to_string(),
                "7".to_string(),
                "value2".to_string(),
                "false".to_string(),
                "value3".to_string(),
            ],
            generated_parameters
        );
        assert_eq!("ls value1 7 value2 false value3", generated_string);
    }

    #[test]
    fn test_populate_parameters_no_parameters() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![0, 1, 2, 4]));

        let non_parameter_strs = vec!["some string".to_string()];
        let parameters = vec![];

        let ret =
            logic.populate_parameters(&parsed(non_parameter_strs, parameters), vec![], Some(rng));
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(generated_parameters.len(), 0);
        assert_eq!("some string", generated_string);
    }

    #[test]
    fn test_populate_parameters_empty() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![0, 1, 2, 4]));

        let non_parameter_strs = vec![];
        let parameters = vec![];

        let ret =
            logic.populate_parameters(&parsed(non_parameter_strs, parameters), vec![], Some(rng));
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(generated_parameters.len(), 0);
        assert_eq!("", generated_string);
    }

    #[test]
    fn test_populate_parameters_too_many_blank_param_values() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![2, 0]));

        let non_parameter_strs = vec!["ls ".to_string(), "".to_string()];
        let parameters = vec![SerializableParameter::Blank];
        let blank_params_values = vec!["value1".to_string(), "value2".to_string()];

        let ret = logic.populate_parameters(
            &parsed(non_parameter_strs, parameters),
            blank_params_values,
            Some(rng),
        );
        assert!(ret.is_ok());

        let (generated_string, generated_parameters) = ret.unwrap();
        assert_eq!(generated_parameters, vec!["value1".to_string()]);
        assert_eq!("ls value1", generated_string);
    }

    #[test]
    fn test_populate_parameters_too_few_blank_param_values() {
        let logic = crate::test_logic();

        let rng = Box::new(MockRng::new(vec![2, 0]));

        let non_parameter_strs = vec!["ls ".to_string(), "".to_string()];
        let parameters = vec![SerializableParameter::Blank];
        let blank_params_values = vec![];

        let ret = logic.populate_parameters(
            &parsed(non_parameter_strs, parameters),
            blank_params_values,
            Some(rng),
        );
        assert!(ret.is_err());
    }

    #[test]
    fn test_only_times_are_updated() {
        let logic = crate::test_logic();
        let values = ["a", "0", "b", "0"].map(str::to_string).to_vec();
        let updated = logic
            .update_times("?{} ?{@unix} ?{@uuid} ?{@date[YYYY]}", values)
            .unwrap();
        assert_eq!((updated[0].as_str(), updated[2].as_str()), ("a", "b"));
        assert_eq!(updated[1].len(), 10);
        assert_eq!(updated[3].len(), 4);
    }

    #[test]
    fn test_only_used_ports_are_replaced() {
        let logic = crate::test_logic();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let used = listener.local_addr().unwrap().port().to_string();

        let command = "?{} ?{@port} ?{@port}";
        let first = vec![used.clone(), used.clone(), "50321".to_string()];
        let replaced = logic.replace_used_ports(command, first.clone()).unwrap();
        assert_eq!((&replaced[0], &replaced[2]), (&first[0], &first[2]));
        assert_ne!(replaced[1], used);
        assert_eq!(
            logic.replace_used_ports(command, replaced.clone()).unwrap(),
            replaced
        );
    }
}
