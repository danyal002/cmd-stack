import { clearError, showError } from '@/lib/notifications';
import { useUnsavedChanges } from '@/lib/unsaved-changes';
import { cn, summarizeCommand } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { invoke } from '@tauri-apps/api/core';
import { useCommand, useCommands, useSelectCommand } from '@/use-command';
import { Command } from '@/types/command';
import { Star } from 'lucide-react';

const FAVOURITE_ERROR = 'The favourite could not be changed';

interface CommandListProps {
  items: Command[];
  /** Only provided if there are filters */
  onClearFilters?: () => void;
}

export function CommandList({ items, onClearFilters }: CommandListProps) {
  const [command] = useCommand();
  const selectCommand = useSelectCommand();
  const [, refreshCommands] = useCommands();
  const unsavedChanges = useUnsavedChanges();

  function toggleFavourite(command: Command) {
    invoke('update_command', {
      commandId: command.id,
      command: { ...command, favourite: !command.favourite },
    })
      .then(() => {
        clearError(FAVOURITE_ERROR);
        refreshCommands();
      })
      .catch((error) => showError(FAVOURITE_ERROR, error));
  }

  if (items.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-muted-foreground">
        No commands found
        {onClearFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="mx-auto mt-2 block cursor-pointer underline underline-offset-2 hover:text-foreground"
          >
            Clear filters
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-4 pt-0">
      {items.map((item) => (
        <div key={item.id} className="group relative">
          <button
            type="button"
            className={cn(
              'flex w-full flex-col items-start gap-2 rounded-lg border p-3 text-left text-sm transition-all hover:bg-accent',
              command.selected === item.id && 'bg-muted',
            )}
            onClick={() => selectCommand(item.id)}
          >
            <div className="flex w-full flex-col gap-1">
              <div className="flex items-center">
                <div className="truncate flex items-center gap-2">
                  <div className="truncate font-semibold">
                    {item.name || summarizeCommand(item.command)}
                  </div>
                  {unsavedChanges.has(item.id) && (
                    <span
                      role="img"
                      aria-label="Has unsaved changes"
                      title="Has unsaved changes"
                      className="size-2 shrink-0 rounded-full bg-brand"
                    />
                  )}
                </div>
              </div>
              {item.name && (
                <div className="truncate font-robotomono text-xs">
                  {summarizeCommand(item.command)}
                </div>
              )}
            </div>
            {item.note && (
              <div className="line-clamp-2 text-xs text-muted-foreground">
                {item.note.substring(0, 300)}
              </div>
            )}
            <div className="w-full flex items-center gap-2">
              <Badge
                key={item.tag}
                variant={item.tag ? 'outline' : 'secondary'}
                className={cn(!item.tag && 'text-secondary-foreground/40')}
              >
                {item.tag ? item.tag : 'Untagged'}
              </Badge>
            </div>
          </button>
          <button
            type="button"
            aria-label="Favourite"
            aria-pressed={item.favourite}
            onClick={() => toggleFavourite(item)}
            className={cn(
              'absolute right-3 bottom-3 rounded-sm p-1 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden',
              item.favourite && 'opacity-100',
            )}
          >
            <Star
              className={cn('size-3.5', item.favourite && 'fill-current')}
            />
          </button>
        </div>
      ))}
    </div>
  );
}
