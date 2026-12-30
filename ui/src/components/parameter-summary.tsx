import { cn } from '@/lib/utils';
import {
  describeGenerated,
  isTime,
  isUserProvided,
  Parameter,
  ParameterType,
} from '@/types/parameter';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { parameterColour } from './editor/script-viewer';

const HINTS = [
  { example: '?{}', description: 'You fill this in each time' },
  {
    example: '?{branch=main}',
    description: 'Has a name and a default. Use ?{branch} to repeat it',
  },
  {
    example: '?{@int[1,100]}',
    description: 'Random number. Type ?{@ to see dates, choices, and more',
  },
];

/** Lists the parameters of a command while it is written */
export function ParameterSummary({ command }: { command: string }) {
  const [parameters, setParameters] = useState<Parameter[]>([]);
  /** Examples for the parameters which are the current time */
  const [values, setValues] = useState<string[]>([]);

  useEffect(() => {
    let isCurrent = true;
    invoke<Parameter[]>('parse_parameters', { command })
      .then(async (parameters) => {
        const [, values] = parameters.some(isTime)
          ? await invoke<[string, string[]]>('generate_parameters', {
              command,
              blankParamValues: parameters.filter(isUserProvided).map(() => ''),
            })
          : ['', []];
        if (!isCurrent) return;
        setParameters(parameters);
        setValues(values);
      })
      // The editor already shows what is wrong, so keep showing the last valid ones
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [command]);

  return (
    // Has space for the hints, so that nothing moves when parameters replace them
    <ul className="min-h-18 text-xs text-muted-foreground">
      {parameters.length === 0 &&
        HINTS.map(({ example, description }) => (
          <li key={example} className="flex h-6 items-center gap-2">
            <code className="w-28 shrink-0 font-robotomono text-foreground/80">
              {example}
            </code>
            <span className="truncate">{description}</span>
          </li>
        ))}
      {parameters.map((parameter, index) => (
        <li key={index} className="flex h-6 items-center gap-2">
          {parameter.name ? (
            <span
              className={cn(
                'cm-parameter px-1.5 py-0.5',
                parameterColour(parameters, index),
              )}
            >
              {parameter.name}
            </span>
          ) : (
            <code className="max-w-40 truncate font-robotomono text-foreground/80">
              {unnamedExample(parameter)}
            </code>
          )}
          <span className="truncate">
            {describe(parameter)}
            {isTime(parameter) && values[index] && `: ${values[index]}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** How an unnamed parameter is written, without its limits */
function unnamedExample(parameter: Parameter): string {
  switch (parameter.type) {
    case ParameterType.Blank:
      return '?{}';
    case ParameterType.Default:
      return `?{${parameter.data.value}}`;
    case ParameterType.Choice:
      return '?{@choice}';
    case ParameterType.Boolean:
      return '?{@bool}';
    default:
      return `?{@${parameter.type.toLowerCase()}}`;
  }
}

function describe(parameter: Parameter): string {
  switch (parameter.type) {
    case ParameterType.Blank:
      return 'You fill this in each time';
    case ParameterType.Default:
      return `“${parameter.data.value}” unless you change it`;
    case ParameterType.Choice:
      return `You choose ${parameter.data.options.map((o) => o || 'nothing').join(' or ')}`;
    default:
      return describeGenerated(parameter);
  }
}
