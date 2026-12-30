import { isUserProvided, Parameter, ParameterType } from '@/types/parameter';
import { cn } from '@/lib/utils';
import { parameterColour } from '../editor/script-viewer';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import { Select } from '../ui/select';

/** Shown for options that add nothing to the command */
const NO_VALUE = '(nothing)';

interface ParamViewerProps {
  parameters: Parameter[];
  /** What the user entered, or the generated value for random parameters */
  values: string[];
  onChangeValue: (parameter: number, value: string) => void;
  onFocusParameter: (parameter: number | null) => void;
}

/** The id of the input for a parameter */
export function parameterInputId(parameter: number): string {
  return `parameter-${parameter}`;
}

export function ParamViewer({
  parameters,
  values,
  onChangeValue,
  onFocusParameter,
}: ParamViewerProps) {
  return (
    <div className="grid grid-cols-[fit-content(45%)_1fr] items-center gap-x-4 gap-y-3 text-sm">
      {parameters.map((parameter, index) => {
        if (isUserProvided(parameter)) {
          return (
            <BlankParam
              key={index}
              id={parameterInputId(index)}
              value={values[index]}
              onChange={(value) => onChangeValue(index, value)}
              onFocus={() => onFocusParameter(index)}
              onBlur={() => onFocusParameter(null)}
              label={parameter.name ?? unnamedLabel(parameters, index)}
              colour={parameterColour(parameters, index)}
              defaultValue={
                parameter.type === ParameterType.Default
                  ? parameter.data.value
                  : undefined
              }
              options={
                parameter.type === ParameterType.Choice
                  ? parameter.data.options
                  : undefined
              }
            />
          );
        } else {
          return (
            <Param
              key={index}
              parameter={parameter}
              colour={parameterColour(parameters, index)}
              generatedValue={values[index]}
            />
          );
        }
      })}
    </div>
  );
}

/** Matches the numbers used when displaying the command */
function unnamedLabel(parameters: Parameter[], index: number): string {
  const number = parameters
    .slice(0, index + 1)
    .filter((p) => isUserProvided(p) && !p.name).length;
  return `${parameters[index].type} ?{${number}}`;
}

interface ParamProps {
  parameter: Parameter;
  colour?: string;
  generatedValue: string;
}

function Param({ parameter, colour, generatedValue }: ParamProps) {
  return (
    <>
      <Label className="font-normal">
        {parameter.name && (
          <>
            <ParamName name={parameter.name} colour={colour} />{' '}
          </>
        )}
        {parameter.type == ParameterType.Uuid ? 'UUID' : parameter.type}{' '}
        {(parameter.type == ParameterType.String ||
          parameter.type == ParameterType.Int) &&
          `(Min: ${parameter.data.min.toString()}, Max: ${parameter.data.max.toString()})`}
      </Label>
      <div className="min-h-9 content-center px-3 font-robotomono font-semibold break-all">
        {generatedValue}
      </div>
    </>
  );
}

/** Named parameters have the same colour as in the script */
function ParamName({ name, colour }: { name: string; colour?: string }) {
  if (!colour) return name;
  return (
    <span className={cn('cm-parameter px-1.5 py-0.5', colour)}>{name}</span>
  );
}

interface BlankParamProps {
  id: string;
  onFocus: () => void;
  onBlur: () => void;
  label: string;
  colour?: string;
  value: string;
  defaultValue?: string;
  /** Only provided if the user has to choose one of them */
  options?: string[];
  onChange: (value: string) => void;
}

function BlankParam({
  id,
  onFocus,
  onBlur,
  label,
  colour,
  value,
  defaultValue,
  options,
  onChange,
}: BlankParamProps) {
  return (
    <>
      <Label id={`${id}-label`} htmlFor={id} className="font-normal">
        <ParamName name={label} colour={colour} />
      </Label>
      {options ? (
        <Select
          id={id}
          labelId={`${id}-label`}
          options={options.map((option) => ({
            value: option,
            label: option || NO_VALUE,
          }))}
          value={value}
          valueLabel={value || NO_VALUE}
          onChange={onChange}
          onFocus={onFocus}
          onBlur={onBlur}
          className="h-9 justify-between font-robotomono"
        />
      ) : (
        <Input
          id={id}
          onFocus={onFocus}
          onBlur={onBlur}
          autoCapitalize="off"
          autoCorrect="off"
          placeholder={defaultValue ?? 'Fill in'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="font-robotomono placeholder:font-sans"
        />
      )}
    </>
  );
}
