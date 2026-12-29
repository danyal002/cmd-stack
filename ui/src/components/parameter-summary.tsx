import { cn } from '@/lib/utils';
import { Parameter, ParameterType } from '@/types/parameter';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';
import { parameterColour } from './editor/script-viewer';

/** Lists the parameters of a command while it is written */
export function ParameterSummary({ command }: { command: string }) {
  const [parameters, setParameters] = useState<Parameter[]>([]);

  useEffect(() => {
    let isCurrent = true;
    invoke<Parameter[]>('parse_parameters', { command })
      .then((parameters) => isCurrent && setParameters(parameters))
      // The editor already shows what is wrong, so keep showing the last valid ones
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [command]);

  return (
    <ul className="flex min-h-6 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {parameters.length === 0 && (
        <li>
          Use <code className="font-robotomono">{'@{value}'}</code> for the
          parts that change each time
        </li>
      )}
      {parameters.map((parameter, index) => (
        <li key={index} className="flex min-w-0 items-center gap-1.5">
          {parameter.name && (
            <span
              className={cn(
                'cm-parameter px-1.5 py-0.5',
                parameterColour(parameters, index),
              )}
            >
              {parameter.name}
            </span>
          )}
          <span className="truncate">{describe(parameter)}</span>
        </li>
      ))}
    </ul>
  );
}

function describe(parameter: Parameter): string {
  switch (parameter.type) {
    case ParameterType.Blank:
      return 'You fill this in';
    case ParameterType.Default:
      return `“${parameter.data.value}” unless you change it`;
    case ParameterType.String:
      return `Random text (${parameter.data.min} to ${parameter.data.max} characters)`;
    case ParameterType.Int:
      return `Random number (${parameter.data.min} to ${parameter.data.max})`;
    case ParameterType.Boolean:
      return 'Randomly true or false';
    case ParameterType.Uuid:
      return 'Random UUID';
  }
}
