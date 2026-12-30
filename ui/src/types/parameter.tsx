export enum ParameterType {
  String = 'String',
  Int = 'Int',
  Boolean = 'Boolean',
  Uuid = 'Uuid',
  Blank = 'Blank',
  Default = 'Default',
  Choice = 'Choice',
  Date = 'Date',
  Timestamp = 'Timestamp',
  Unix = 'Unix',
  Port = 'Port',
  Words = 'Words',
}

export type Parameter = {
  /** Only set for parameters which can be used more than once */
  name: string | null;
} & (
  | {
      type: ParameterType.String | ParameterType.Int | ParameterType.Port;
      data: { min: number; max: number };
    }
  | { type: ParameterType.Default; data: { value: string } }
  | { type: ParameterType.Choice; data: { options: string[] } }
  | { type: ParameterType.Date; data: { format: string; utc: boolean } }
  | { type: ParameterType.Timestamp; data: { utc: boolean } }
  | { type: ParameterType.Unix; data: { milliseconds: boolean } }
  | { type: ParameterType.Words; data: { count: number } }
  | { type: ParameterType.Boolean | ParameterType.Uuid | ParameterType.Blank }
);

/** Whether the user is asked to provide a value for this parameter */
export function isUserProvided(parameter: Parameter): boolean {
  return (
    parameter.type === ParameterType.Blank ||
    parameter.type === ParameterType.Default ||
    parameter.type === ParameterType.Choice
  );
}

/** Whether the value of this parameter is the current time */
export function isTime(parameter: Parameter): boolean {
  return (
    parameter.type === ParameterType.Date ||
    parameter.type === ParameterType.Timestamp ||
    parameter.type === ParameterType.Unix
  );
}

/** Describes a parameter whose value is generated. ex. "Random number, 1 to 10" */
export function describeGenerated(parameter: Parameter): string {
  switch (parameter.type) {
    case ParameterType.Uuid:
      return 'Random UUID';
    case ParameterType.Boolean:
      return 'Random true or false';
    case ParameterType.Int:
      return `Random number, ${parameter.data.min} to ${parameter.data.max}`;
    case ParameterType.String:
      return `Random text, ${parameter.data.min} to ${parameter.data.max} characters`;
    case ParameterType.Date:
      return `Current time as ${parameter.data.format}${parameter.data.utc ? ' in UTC' : ''}`;
    case ParameterType.Timestamp:
      return parameter.data.utc
        ? 'Current time in UTC'
        : 'Current time with its time zone';
    case ParameterType.Unix:
      return `Current Unix time in ${parameter.data.milliseconds ? 'milliseconds' : 'seconds'}`;
    case ParameterType.Port:
      return `Free port, ${parameter.data.min} to ${parameter.data.max}`;
    case ParameterType.Words:
      return 'Random words, such as brave-otter';
    default:
      return '';
  }
}

/** A place in a command where a parameter is used */
export type ParameterUsage = {
  from: number;
  to: number;
  /** Whether this gives the parameter its name and value. ex. `?{env=staging}` */
  is_definition: boolean;
  /** Null if the parameter is invalid */
  parameter: Parameter | null;
  problem: { severity: 'error' | 'warning'; message: string } | null;
};

export type FilledValue = {
  from: number;
  to: number;
  /** The index of the parameter that the value is for */
  parameter: number;
};

/** A command where the parameters have been replaced by values */
export type FilledCommand = {
  command: string;
  values: FilledValue[];
};
