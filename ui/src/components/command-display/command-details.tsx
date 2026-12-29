import { Command } from '@/types/command';
import { format, formatDistanceToNow } from 'date-fns';
import { Pencil } from 'lucide-react';
import { Fragment } from 'react';
import { RemoveDialog } from '../remove-dialog';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { EditableText } from '../ui/editable-text';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface CommandDetailsProps {
  command: Command;
  onSave: (changes: Partial<Command>) => void;
  onEditCommand: () => void;
}

export function CommandDetails({
  command,
  onSave,
  onEditCommand,
}: CommandDetailsProps) {
  return (
    <div className="flex items-start gap-2 p-4 pr-2 pb-3">
      {/* The text has padding, so that it can be highlighted */}
      <div className="-mx-1.5 min-w-0 flex-1">
        <EditableText
          label="Name"
          placeholder="Add a name"
          value={command.name ?? ''}
          onSave={(name) => onSave({ name })}
          className="text-lg leading-tight font-semibold"
        >
          {command.name || <Placeholder>Add a name</Placeholder>}
        </EditableText>
        <EditableText
          label="Note"
          placeholder="Add a note"
          value={command.note ?? ''}
          onSave={(note) => onSave({ note })}
          isMultiline
          className="text-sm text-muted-foreground"
        >
          {command.note || <Placeholder>Add a note</Placeholder>}
        </EditableText>
        <div className="mt-1 flex min-h-6 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <div className="max-w-full">
            <EditableText
              label="Tag"
              placeholder="Add a tag"
              value={command.tag ?? ''}
              onSave={(tag) => onSave({ tag })}
              className="leading-[22px]"
            >
              {command.tag ? (
                <TagPath tag={command.tag} />
              ) : (
                <Placeholder>Add a tag</Placeholder>
              )}
            </EditableText>
          </div>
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
        </div>
      </div>
      <div className="flex shrink-0">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              type="button"
              size="icon"
              onClick={onEditCommand}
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

function Placeholder({ children }: { children: React.ReactNode }) {
  return (
    <span className="font-normal text-muted-foreground/60">{children}</span>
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
