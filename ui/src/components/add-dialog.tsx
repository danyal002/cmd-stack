import {
  Dialog,
  DialogContent,
  DialogHeader,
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
        className="max-h-screen max-w-2xl overflow-y-auto"
        onEscapeKeyDown={(e) => {
          // The editor uses escape to close suggestions and the search panel
          if ((e.target as Element).closest('.cm-editor')) e.preventDefault();
        }}
      >
        <DialogHeader>
          <AddForm tag={tag} onSuccess={close} onDirtyChange={setIsDirty} />
        </DialogHeader>
        <DiscardDialog
          open={isConfirming}
          onCancel={() => setIsConfirming(false)}
          onDiscard={close}
        />
      </DialogContent>
    </Dialog>
  );
}
