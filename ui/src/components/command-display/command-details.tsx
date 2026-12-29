import { Command } from '@/types/command';
import { format, formatDistanceToNow } from 'date-fns';
import { Pencil } from 'lucide-react';
import { Fragment } from 'react';
import { Control } from 'react-hook-form';
import { z } from 'zod';
import { RemoveDialog } from '../remove-dialog';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '../ui/form';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import type { FormSchema } from './command-display';

export type EditableField = 'command' | 'name' | 'tag' | 'note';

interface CommandDetailsProps {
  command: Command;
  /** Starts editing, and focuses the field */
  onEdit: (field: EditableField) => void;
}

export function CommandDetails({ command, onEdit }: CommandDetailsProps) {
  return (
    <div className="flex items-start gap-2 p-4 pr-2 pb-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        {command.name && (
          <h2 className="text-lg leading-tight font-semibold break-words">
            {command.name}
          </h2>
        )}
        {command.note && (
          <p className="max-h-24 overflow-y-auto text-sm break-words whitespace-pre-wrap text-muted-foreground select-text">
            {command.note}
          </p>
        )}
        <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {command.tag && <TagPath tag={command.tag} />}
          {command.last_used > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  Last used{' '}
                  {formatDistanceToNow(new Date(command.last_used * 1000), {
                    addSuffix: true,
                  })}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {format(new Date(command.last_used * 1000), 'PPp')}
              </TooltipContent>
            </Tooltip>
          )}
          {!command.name && (
            <AddButton onClick={() => onEdit('name')}>Add a name</AddButton>
          )}
          {!command.tag && (
            <AddButton onClick={() => onEdit('tag')}>Add a tag</AddButton>
          )}
          {!command.note && (
            <AddButton onClick={() => onEdit('note')}>Add a note</AddButton>
          )}
        </div>
      </div>
      <div className="flex shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              type="button"
              size="icon"
              onClick={() => onEdit('command')}
            >
              <Pencil className="h-4 w-4" />
              <span className="sr-only">Edit command</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Edit command</TooltipContent>
        </Tooltip>
        <RemoveDialog command={command} />
      </div>
    </div>
  );
}

function TagPath({ tag }: { tag: string }) {
  const parts = tag.split('/');
  return (
    <span className="flex flex-wrap items-center gap-1">
      {parts.map((part, index) => (
        <Fragment key={index}>
          {index > 0 && <span className="font-semibold">/</span>}
          <Badge
            variant={index === parts.length - 1 ? 'outline' : 'secondary'}
            className={
              index < parts.length - 1
                ? 'text-secondary-foreground/40'
                : undefined
            }
          >
            {part}
          </Badge>
        </Fragment>
      ))}
    </span>
  );
}

interface AddButtonProps {
  onClick: () => void;
  children: React.ReactNode;
}

function AddButton({ onClick, children }: AddButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
    >
      + {children}
    </button>
  );
}

interface CommandDetailsFormProps {
  control: Control<z.infer<typeof FormSchema>>;
  autoFocus: EditableField;
}

export function CommandDetailsForm({
  control,
  autoFocus,
}: CommandDetailsFormProps) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 p-4 pb-3">
      <DetailsField control={control} name="name" label="Name">
        {(field) => (
          <Input
            placeholder="Add a name"
            autoFocus={autoFocus === 'name'}
            {...field}
          />
        )}
      </DetailsField>
      <DetailsField control={control} name="tag" label="Tag">
        {(field) => (
          <Input
            placeholder="Add a tag"
            autoCapitalize="off"
            autoCorrect="off"
            autoFocus={autoFocus === 'tag'}
            {...field}
          />
        )}
      </DetailsField>
      <DetailsField control={control} name="note" label="Note">
        {(field) => (
          <Textarea
            placeholder="Add a note"
            className="max-h-24 min-h-9 resize-none py-1.5"
            autoFocus={autoFocus === 'note'}
            {...field}
            ref={(textarea) => {
              field.ref(textarea);
              if (!textarea) return;
              // Fit to the note
              textarea.style.height = '0px';
              textarea.style.height = `${textarea.scrollHeight + 2}px`;
            }}
          />
        )}
      </DetailsField>
    </div>
  );
}

interface DetailsFieldProps {
  control: Control<z.infer<typeof FormSchema>>;
  name: 'name' | 'tag' | 'note';
  label: string;
  children: (field: {
    value: string;
    onChange: (...event: unknown[]) => void;
    onBlur: () => void;
    ref: React.RefCallback<unknown>;
  }) => React.ReactElement;
}

function DetailsField({ control, name, label, children }: DetailsFieldProps) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field }) => (
        <FormItem className="contents *:not-first:mt-0">
          <FormLabel>{label}</FormLabel>
          <div>
            <FormControl>{children(field)}</FormControl>
            <FormMessage />
          </div>
        </FormItem>
      )}
    />
  );
}
