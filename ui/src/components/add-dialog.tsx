import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { clearError, showError, showNotice } from '@/lib/notifications';
import { readScriptFile, useFileDrop } from '@/lib/script-file';
import { AddForm, NewCommand } from './add-form';
import { DiscardDialog } from './discard-dialog';
import { Button } from '@/components/ui/button';
import { useShortcut } from '@/lib/shortcuts';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

const EMPTY: NewCommand = {
  command: '',
  name: '',
  tag: '',
  note: '',
  favourite: false,
};

const FILE_ERROR = 'The file could not be opened';

interface AddDialogProps {
  /** The initial tag of the new command */
  tag: string;
}

export function AddDialog({ tag }: AddDialogProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<NewCommand>(EMPTY);
  const [isConfirming, setIsConfirming] = useState(false);
  const isBlank = draft.command.trim() === '';
  const isDirty =
    draft.command + draft.name + draft.note !== '' || draft.tag !== tag;

  useShortcut('n', openDialog);
  const isDragging = useFileDrop(
    ([file, ...others]) => {
      // Another dialog is open
      if (!open && document.querySelector('[role=dialog]')) return;
      if (others.length > 0) showNotice('Only the first file was opened');
      if (file) openFile(file);
    },
    () => open && isBlank,
  );

  function openDialog() {
    setDraft({ ...EMPTY, tag });
    setOpen(true);
  }

  async function openFile(file: File) {
    if (open && !isBlank) {
      showNotice(
        'The file was not opened',
        'Clear the command first, or drop the file where you want to insert it.',
      );
      return;
    }
    try {
      const { name, text } = await readScriptFile(file);
      clearError(FILE_ERROR);
      const current = open ? draft : { ...EMPTY, tag };
      setDraft({ ...current, command: text, name: current.name || name });
      setOpen(true);
    } catch (error) {
      showError(FILE_ERROR, error);
    }
  }

  function close() {
    setIsConfirming(false);
    setOpen(false);
  }

  function onOpenChange(isOpen: boolean) {
    if (isOpen) {
      openDialog();
    } else if (isDirty) {
      setIsConfirming(true);
    } else {
      close();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {isDragging && (
        <div className="pointer-events-none fixed inset-2 z-60 flex items-end justify-center rounded-xl border-2 border-dashed border-brand pb-6">
          <span className="rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-slate-900">
            Drop a script to add it
          </span>
        </div>
      )}
      <Tooltip>
        <DialogTrigger asChild>
          <TooltipTrigger asChild>
            <Button variant="outline" type="button" size="icon">
              <Plus className="h-4 w-4" />
              <span className="sr-only">Add command</span>
            </Button>
          </TooltipTrigger>
        </DialogTrigger>
        <TooltipContent>Add command (⌘N)</TooltipContent>
      </Tooltip>
      <DialogContent
        // Stays in place while the command grows
        className="top-[12vh] max-h-[80vh] max-w-2xl translate-y-0 overflow-y-auto data-[state=closed]:slide-out-to-top-2 data-[state=open]:slide-in-from-top-2"
        aria-describedby={undefined}
        onEscapeKeyDown={(e) => {
          // Escape closes any suggestions or search panel first
          const target = e.target as Element;
          const editor = target.closest('.cm-editor');
          if (
            target.getAttribute('aria-expanded') === 'true' ||
            editor?.querySelector('.cm-tooltip-autocomplete, .cm-search')
          ) {
            e.preventDefault();
          }
        }}
      >
        <DialogTitle className="sr-only">Add a command</DialogTitle>
        <AddForm
          draft={draft}
          onChange={(changes) =>
            setDraft((current) => ({ ...current, ...changes }))
          }
          onOpenFile={openFile}
          onSuccess={close}
          onCancel={() => onOpenChange(false)}
        />
        <DiscardDialog
          open={isConfirming}
          onCancel={() => setIsConfirming(false)}
          onDiscard={close}
        />
      </DialogContent>
    </Dialog>
  );
}
