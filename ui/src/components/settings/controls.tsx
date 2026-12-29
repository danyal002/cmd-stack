import { cn } from '@/lib/utils';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

interface Option {
  value: string;
  label: string;
}

interface SettingGroupProps {
  title: string;
  children: React.ReactNode;
}

export function SettingGroup({ title, children }: SettingGroupProps) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="mb-1.5 text-xs font-medium text-muted-foreground">
        {title}
      </h3>
      <div className="divide-y rounded-lg border">{children}</div>
    </section>
  );
}

interface SettingRowProps {
  label: string;
  description?: string;
  /** Receives the ID of the label */
  children: (labelId: string) => React.ReactNode;
}

function SettingRow({ label, description, children }: SettingRowProps) {
  const id = useId();
  return (
    <div className="flex min-h-12 items-center justify-between gap-4 px-3 py-2">
      <div className="min-w-0">
        <div id={id} className="text-sm">
          {label}
        </div>
        {description && (
          <div className="text-xs text-muted-foreground">{description}</div>
        )}
      </div>
      {children(id)}
    </div>
  );
}

interface SwitchSettingProps {
  label: string;
  description?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}

export function SwitchSetting({ isOn, onChange, ...row }: SwitchSettingProps) {
  return (
    <SettingRow {...row}>
      {(labelId) => (
        <button
          type="button"
          role="switch"
          aria-checked={isOn}
          aria-labelledby={labelId}
          onClick={() => onChange(!isOn)}
          className={cn(
            'h-5 w-9 shrink-0 cursor-pointer rounded-full p-0.5 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-hidden',
            isOn ? 'bg-brand' : 'bg-input',
          )}
        >
          <span
            className={cn(
              'block size-4 rounded-full bg-white shadow-sm transition-transform',
              isOn && 'translate-x-4',
            )}
          />
        </button>
      )}
    </SettingRow>
  );
}

interface ChoiceSettingProps {
  label: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}

/** Shows every option, for settings that only have a few */
export function SegmentedSetting({
  label,
  options,
  value,
  onChange,
}: ChoiceSettingProps) {
  return (
    <SettingRow label={label}>
      {(labelId) => (
        <div
          role="radiogroup"
          aria-labelledby={labelId}
          className="flex rounded-md bg-muted p-0.5 text-xs"
        >
          {options.map((option) => (
            <label
              key={option.value}
              className={cn(
                'cursor-pointer rounded-sm px-2.5 py-1 font-medium has-focus-visible:ring-1 has-focus-visible:ring-ring',
                option.value === value
                  ? 'bg-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <input
                type="radio"
                name={labelId}
                value={option.value}
                checked={option.value === value}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          ))}
        </div>
      )}
    </SettingRow>
  );
}

interface MenuSettingProps extends ChoiceSettingProps {
  /** The label of the current value, which may not be one of the options */
  valueLabel: string;
  /** Shown after the options */
  action?: { label: string; onClick: () => void };
}

export function MenuSetting({
  label,
  options,
  value,
  onChange,
  valueLabel,
  action,
}: MenuSettingProps) {
  return (
    <SettingRow label={label}>
      {(labelId) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              id={`${labelId}-value`}
              aria-labelledby={`${labelId} ${labelId}-value`}
              className="max-w-56 min-w-0"
            >
              <span className="truncate">{valueLabel}</span>
              <ChevronsUpDown className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => onChange(option.value)}
                className="cursor-pointer"
              >
                <Check className={cn(option.value !== value && 'invisible')} />
                {option.label}
              </DropdownMenuItem>
            ))}
            {action && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={action.onClick}
                  className="cursor-pointer pl-8"
                >
                  {action.label}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </SettingRow>
  );
}
