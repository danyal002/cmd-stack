import {
  FilledCommand,
  isUserProvided,
  Parameter,
  ParameterType,
} from '@/types/parameter';
import { showError } from '@/lib/notifications';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useMemo, useState } from 'react';

interface ParsedCommand {
  text: string;
  parameters: Parameter[];
}

/** Identifies parameters, so that their values are kept while the command is edited */
function parameterKeys(parameters: Parameter[]): string[] {
  let unnamedCount = 0;
  return parameters.map((p) => p.name ?? `#${unnamedCount++}`);
}

/** Random values are only kept if the type of the parameter is the same */
function randomKeys(parameters: Parameter[]): string[] {
  const keys = parameterKeys(parameters);
  return parameters.map(
    (parameter, i) => `${keys[i]} ${JSON.stringify(parameter)}`,
  );
}

async function generateValues({
  text,
  parameters,
}: ParsedCommand): Promise<Record<string, string>> {
  const blanks = parameters.filter(isUserProvided).map(() => '');
  const [, values] = await invoke<[string, string[]]>('generate_parameters', {
    command: text,
    blankParamValues: blanks,
  });
  return Object.fromEntries(
    randomKeys(parameters).map((key, i) => [key, values[i]]),
  );
}

/** Parses a command, and fills in its parameters */
export function useFilledCommand(text: string) {
  // While the text is invalid, this is the last valid version of it
  const [parsed, setParsed] = useState<ParsedCommand | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [userValues, setUserValues] = useState<Record<string, string>>({});
  const [randomValues, setRandomValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{
    filled: FilledCommand;
    parsed: ParsedCommand;
    values: string[];
  } | null>(null);

  useEffect(() => {
    let isCurrent = true;

    async function parse() {
      const parameters = await invoke<Parameter[]>('parse_parameters', {
        command: text,
      });
      const newParsed = { text, parameters };
      const newValues = await generateValues(newParsed);
      if (!isCurrent) return;

      setRandomValues((values) => ({ ...newValues, ...values }));
      setParsed(newParsed);
      setProblem(null);
    }
    parse().catch((error) => {
      if (isCurrent) setProblem(String(error));
    });

    return () => {
      isCurrent = false;
    };
  }, [text]);

  /** What the user entered, or the generated value for random parameters */
  const values = useMemo(() => {
    if (!parsed) return [];

    const keys = parameterKeys(parsed.parameters);
    const random = randomKeys(parsed.parameters);
    return parsed.parameters.map((parameter, i) => {
      const userValue = userValues[keys[i]];
      if (parameter.type === ParameterType.Choice) {
        const { options } = parameter.data;
        // The options may have changed since the user chose one
        return options.includes(userValue) ? userValue : options[0];
      }
      return isUserProvided(parameter)
        ? (userValue ?? '')
        : (randomValues[random[i]] ?? '');
    });
  }, [parsed, userValues, randomValues]);

  useEffect(() => {
    if (!parsed) return;
    let isCurrent = true;

    invoke<FilledCommand>('replace_parameters', {
      command: parsed.text,
      paramValues: parsed.parameters.map((parameter, i) =>
        parameter.type === ParameterType.Default
          ? values[i] || parameter.data.value
          : values[i],
      ),
    })
      .then((newFilled) => {
        if (isCurrent) setResult({ filled: newFilled, parsed, values });
      })
      .catch((error) =>
        showError('The parameters could not be filled in', error),
      );

    return () => {
      isCurrent = false;
    };
  }, [parsed, values]);

  return {
    parameters: parsed?.parameters ?? NO_PARAMETERS,
    /** Why the text is invalid, or null if it is valid */
    problem,
    values,
    /** Null until the command has been parsed */
    filled: result?.filled ?? null,
    /** Whether `filled` includes the latest text and values, rather than the previous ones */
    isFilledCurrent:
      problem === null &&
      result !== null &&
      result.parsed === parsed &&
      result.parsed.text === text &&
      result.values === values,
    setValue(parameter: number, value: string) {
      const key = parameterKeys(parsed?.parameters ?? [])[parameter];
      setUserValues({ ...userValues, [key]: value });
    },
    regenerate() {
      if (!parsed) return;
      generateValues(parsed)
        .then(setRandomValues)
        .catch((error) => console.error(error));
    },
  };
}

/** Constant, so that the script is only updated when it changes */
const NO_PARAMETERS: Parameter[] = [];
