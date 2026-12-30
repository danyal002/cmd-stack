export enum ParameterType {
  String = 'String',
  Int = 'Int',
  Boolean = 'Boolean',
  Uuid = 'Uuid',
  Blank = 'Blank',
  Default = 'Default',
  Choice = 'Choice',
}

export type Parameter = {
  /** Only set for parameters which can be used more than once */
  name: string | null;
} & (
  | {
      type: ParameterType.String | ParameterType.Int;
      data: { min: number; max: number };
    }
  | { type: ParameterType.Default; data: { value: string } }
  | { type: ParameterType.Choice; data: { options: string[] } }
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
