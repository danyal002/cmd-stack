import { formatBeforeSave } from '@/lib/format';
import { clearError, showError, showNotice } from '@/lib/notifications';
import { cn } from '@/lib/utils';
import { Command } from '@/types/command';
import {
  useCommands,
  useSelectNewCommand,
  useSettings,
  useTags,
} from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { FileUp, Star } from 'lucide-react';
import { startTransition, useRef, useState } from 'react';
import { ScriptEditor } from './editor/script-editor';
import { ParameterSummary } from './parameter-summary';
import { Button } from './ui/button';
import { TextField } from './ui/text-field';

const ADD_ERROR = 'The command could not be added';

export interface NewCommand {
  command: string;
  name: string;
  tag: string;
  note: string;
  favourite: boolean;
}

interface AddFormProps {
  draft: NewCommand;
  onChange: (changes: Partial<NewCommand>) => void;
  onOpenFile: (file: File) => void;
  onSuccess: () => void;
  onCancel: () => void;
}

export function AddForm({
  draft,
  onChange,
  onOpenFile,
  onSuccess,
  onCancel,
}: AddFormProps) {
  const [, refreshCommands] = useCommands();
  const [settings] = useSettings();
  const selectNewCommand = useSelectNewCommand();
  const tags = useTags();

  const { command, name, tag, note, favourite } = draft;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isAdding, setIsAdding] = useState(false);
  const canAdd = command.trim() !== '' && !isAdding;

  async function onAdd() {
    if (!canAdd) return;
    setIsAdding(true);

    try {
      const { command: text, problem } = settings.format_on_save
        ? await formatBeforeSave(command)
        : { command };
      const id = await invoke<Command['id']>('add_command', {
        command: {
          command: text,
          name: name.trim(),
          tag: tag.trim(),
          note: note.trim(),
          favourite,
        },
      });

      clearError(ADD_ERROR);
      if (problem) showNotice('Added without formatting', problem);
      // Both have to finish together, since the command must be loaded to be shown
      startTransition(() => {
        refreshCommands();
        selectNewCommand(id);
      });
      onSuccess();
    } catch (error) {
      showError(ADD_ERROR, error);
      setIsAdding(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key !== 's' && e.key !== 'Enter') return;

    e.preventDefault();
    e.stopPropagation();
    onAdd();
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onAdd();
      }}
      onKeyDownCapture={onKeyDown}
      className="flex min-w-0 flex-col gap-3"
    >
      {/* The command is typed first, so that tab moves from it to the details shown above */}
      <div className="space-y-2">
        <ScriptEditor
          label="Command"
          placeholder="Type or paste a command or script"
          value={command}
          onChange={(command) => onChange({ command })}
          autoFocus
          className="[&_.cm-editor]:max-h-[40vh]"
        />
        <ParameterSummary command={command} />
      </div>
      <div className="-order-1 -mx-1.5 pr-8">
        <TextField
          aria-label="Name"
          placeholder="Add a name"
          value={name}
          onChange={(name) => onChange({ name })}
          onEnter={onAdd}
          className="text-lg leading-tight font-semibold"
        />
        <TextField
          aria-label="Note"
          placeholder="Add a note"
          value={note}
          onChange={(note) => onChange({ note })}
          onEnter={onAdd}
          isMultiline
          className="text-sm"
        />
        <TextField
          aria-label="Tag"
          placeholder="Add a tag, such as docker/deploy"
          value={tag}
          onChange={(tag) => onChange({ tag })}
          onEnter={onAdd}
          options={tags}
          className="text-sm"
        />
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={favourite}
          onClick={() => onChange({ favourite: !favourite })}
          className="-ml-2 px-2 text-muted-foreground"
        >
          <Star className={cn(favourite && 'fill-current')} />
          Favourite
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => fileInputRef.current?.click()}
          className="px-2 text-muted-foreground"
        >
          <FileUp />
          Add from file
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Script file"
          onChange={(e) => {
            const [file] = e.target.files ?? [];
            if (file) onOpenFile(file);
            // Allows the same file to be opened again
            e.target.value = '';
          }}
          className="hidden"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onCancel}
          className="ml-auto"
        >
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!canAdd}>
          Add
          <span aria-hidden className="opacity-60">
            ⌘⏎
          </span>
        </Button>
      </div>
    </form>
  );
}
