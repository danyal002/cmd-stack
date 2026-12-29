import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { AddForm } from './add-form';
import { DiscardDialog } from './discard-dialog';
import { Button } from '@/components/ui/button';
import { useShortcut } from '@/lib/shortcuts';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface AddDialogProps {
  /** The initial tag of the new command */
  tag: string;
}

export function AddDialog({ tag }: AddDialogProps) {
  const [open, setOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);

  useShortcut('n', () => setOpen(true));

  function close() {
    setIsDirty(false);
    setIsConfirming(false);
    setOpen(false);
  }

  function onOpenChange(isOpen: boolean) {
    if (isOpen) {
      setOpen(true);
    } else if (isDirty) {
      setIsConfirming(true);
    } else {
      close();
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
          tag={tag}
          onSuccess={close}
          onCancel={() => onOpenChange(false)}
          onDirtyChange={setIsDirty}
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
