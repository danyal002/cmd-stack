import {
  FilledCommand,
  isTime,
  isUserProvided,
  Parameter,
  ParameterType,
} from '@/types/parameter';
import { showError } from '@/lib/notifications';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useMemo, useRef, useState } from 'react';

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

/** What the user entered, or the generated value for the other parameters */
function combineValues(
  { parameters }: ParsedCommand,
  userValues: Record<string, string>,
  randomValues: Record<string, string>,
): string[] {
  const keys = parameterKeys(parameters);
  const random = randomKeys(parameters);
  return parameters.map((parameter, i) => {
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
}

function fill(
  { text, parameters }: ParsedCommand,
  values: string[],
): Promise<FilledCommand> {
  return invoke<FilledCommand>('replace_parameters', {
    command: text,
    paramValues: parameters.map((parameter, i) =>
      parameter.type === ParameterType.Default
        ? values[i] || parameter.data.value
        : values[i],
    ),
  });
}

function isSame(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

/**
 * Parses a command, and fills in its parameters.
 *
 * Parameters with the current time are kept up to date, unless `isPaused` is true.
 */
export function useFilledCommand(text: string, isPaused: boolean) {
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

  const values = useMemo(
    () => (parsed ? combineValues(parsed, userValues, randomValues) : []),
    [parsed, userValues, randomValues],
  );
  const isResultCurrent =
    result !== null &&
    result.parsed === parsed &&
    isSame(result.values, values);

  useEffect(() => {
    if (!parsed || isResultCurrent) return;
    let isCurrent = true;

    fill(parsed, values)
      .then((filled) => {
        if (isCurrent) setResult({ filled, parsed, values });
      })
      .catch((error) =>
        showError('The parameters could not be filled in', error),
      );

    return () => {
      isCurrent = false;
    };
  }, [parsed, values]);

  const latest = useRef({ parsed, userValues, randomValues, isPaused });
  latest.current = { parsed, userValues, randomValues, isPaused };
  const hasTime = parsed?.parameters.some(isTime) ?? false;

  /**
   * Updates generated values using a function of the backend. Returns the new command, or null if
   * nothing changed
   */
  async function updateValues(
    name: 'update_times' | 'replace_used_ports',
  ): Promise<string | null> {
    const before = latest.current;
    const { parsed, userValues, randomValues } = before;
    if (!parsed || before.isPaused) return null;

    const values = combineValues(parsed, userValues, randomValues);
    const newValues = await invoke<string[]>(name, {
      command: parsed.text,
      paramValues: values,
    });
    if (isSame(values, newValues)) return null;

    const filled = await fill(parsed, newValues);
    const now = latest.current;
    if (
      now.isPaused ||
      now.parsed !== parsed ||
      now.userValues !== userValues ||
      now.randomValues !== randomValues
    ) {
      return null;
    }
    // Both change together, so that the command can be used at any moment
    const newRandomValues = { ...randomValues };
    randomKeys(parsed.parameters).forEach((key, i) => {
      if (!isUserProvided(parsed.parameters[i])) {
        newRandomValues[key] = newValues[i];
      }
    });
    setRandomValues(newRandomValues);
    setResult({ filled, parsed, values: newValues });
    return filled.command;
  }

  useEffect(() => {
    if (!hasTime) return;
    const onUpdate = () => {
      updateValues('update_times').catch((error) => console.error(error));
    };
    const interval = setInterval(onUpdate, 1000);
    // Timers are slowed down while the window is in the background
    window.addEventListener('focus', onUpdate);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onUpdate);
    };
  }, [hasTime]);

  return {
    parameters: parsed?.parameters ?? NO_PARAMETERS,
    /** Why the text is invalid, or null if it is valid */
    problem,
    values,
    /** Null until the command has been parsed */
    filled: result?.filled ?? null,
    /** Whether `filled` includes the latest text and values, rather than the previous ones */
    isFilledCurrent:
      problem === null && isResultCurrent && parsed?.text === text,
    setValue(parameter: number, value: string) {
      const key = parameterKeys(parsed?.parameters ?? [])[parameter];
      setUserValues({ ...userValues, [key]: value });
    },
    /** Returns the command with other ports, or null if all of them are still free */
    async replaceUsedPorts(): Promise<string | null> {
      const hasPort = parsed?.parameters.some(
        (p) => p.type === ParameterType.Port,
      );
      return hasPort ? updateValues('replace_used_ports') : null;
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
