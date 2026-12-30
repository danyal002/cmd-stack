import { cn } from '@/lib/utils';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from './button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu';

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  id: string;
  /** The ID of the element with the label */
  labelId: string;
  options: SelectOption[];
  value: string;
  /** The label of the current value, which may not be one of the options */
  valueLabel: string;
  onChange: (value: string) => void;
  /** Shown after the options */
  action?: { label: string; onClick: () => void };
  onFocus?: () => void;
  onBlur?: () => void;
  className?: string;
}

/** Lets the user choose an option from a menu */
export function Select({
  id,
  labelId,
  options,
  value,
  valueLabel,
  onChange,
  action,
  onFocus,
  onBlur,
  className,
}: SelectProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          id={id}
          aria-labelledby={`${labelId} ${id}`}
          onFocus={onFocus}
          onBlur={onBlur}
          className={cn('min-w-0', className)}
        >
          <span className="truncate">{valueLabel}</span>
          <ChevronsUpDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        {options.map((option, index) => (
          <DropdownMenuItem
            key={index}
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
  );
}
