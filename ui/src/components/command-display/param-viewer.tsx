import { isUserProvided, Parameter, ParameterType } from '@/types/parameter';
import { cn } from '@/lib/utils';
import { parameterColour } from '../editor/script-viewer';
import { Label } from '../ui/label';
import { Input } from '../ui/input';

interface ParamViewerProps {
  parameters: Parameter[];
  generatedValues: string[];
  blankParamValues: string[];
  setBlankParam: (index: number, value: string) => void;
  onFocusParameter: (parameter: number | null) => void;
}

/** The id of the input for a parameter */
export function parameterInputId(parameter: number): string {
  return `parameter-${parameter}`;
}

export function ParamViewer({
  parameters,
  generatedValues,
  blankParamValues,
  setBlankParam,
  onFocusParameter,
}: ParamViewerProps) {
  return (
    <div className="grid grid-cols-[fit-content(45%)_1fr] items-center gap-x-4 gap-y-3 text-sm">
      {parameters.map((parameter, index) => {
        if (isUserProvided(parameter)) {
          let blankIndex = parameters
            .slice(0, index)
            .filter(isUserProvided).length;

          return (
            <BlankParam
              key={index}
              id={parameterInputId(index)}
              setBlankParam={setBlankParam}
              onFocus={() => onFocusParameter(index)}
              onBlur={() => onFocusParameter(null)}
              blankIndex={blankIndex}
              label={parameter.name ?? unnamedLabel(parameters, index)}
              colour={parameterColour(parameters, index)}
              blankParamValue={blankParamValues[blankIndex]}
              defaultValue={
                parameter.type === ParameterType.Default
                  ? parameter.data.value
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
              generatedValue={generatedValues[index] ?? ''}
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
  const type =
    parameters[index].type === ParameterType.Default ? 'Default' : 'Blank';

  return `${type} @{${number}}`;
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
  blankIndex: number;
  label: string;
  colour?: string;
  blankParamValue: string;
  defaultValue?: string;
  setBlankParam: (index: number, value: string) => void;
}

function BlankParam({
  id,
  onFocus,
  onBlur,
  blankIndex,
  label,
  colour,
  blankParamValue,
  defaultValue,
  setBlankParam,
}: BlankParamProps) {
  function onChange(e: React.ChangeEvent<HTMLInputElement>): void {
    const input = e.target.value;
    setBlankParam(blankIndex, input);
  }

  return (
    <>
      <Label htmlFor={id} className="font-normal">
        <ParamName name={label} colour={colour} />
      </Label>
      <Input
        id={id}
        onFocus={onFocus}
        onBlur={onBlur}
        autoCapitalize="off"
        autoCorrect="off"
        placeholder={defaultValue ?? 'Fill in'}
        value={blankParamValue}
        onChange={onChange}
        className="font-robotomono placeholder:font-sans"
      />
    </>
  );
}
