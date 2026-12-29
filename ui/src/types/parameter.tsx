export enum ParameterType {
  String = 'String',
  Int = 'Int',
  Boolean = 'Boolean',
  Uuid = 'Uuid',
  Blank = 'Blank',
  Default = 'Default',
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
  | { type: ParameterType.Boolean | ParameterType.Uuid | ParameterType.Blank }
);

/** Whether the user is asked to provide a value for this parameter */
export function isUserProvided(parameter: Parameter): boolean {
  return (
    parameter.type === ParameterType.Blank ||
    parameter.type === ParameterType.Default
  );
}
