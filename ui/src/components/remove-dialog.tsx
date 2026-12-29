import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { summarizeCommand } from '@/lib/utils';
import { Command } from '@/types/command';
import { useCommand, useCommands } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface RemoveDialogProps {
  command: Command;
}

export function RemoveDialog({ command }: RemoveDialogProps) {
  const [, refreshCommands] = useCommands();
  const [_, setCommand] = useCommand();
  const [open, setOpen] = useState(false);

  function onDelete() {
    invoke('delete_command', { command: { id: command.id } })
      .then((res) => {
        console.log(res);
        toast({
          title: 'Command deleted ✅',
        });

        refreshCommands();
        setCommand({ selected: null });
        setOpen(false);
      })
      .catch((error) => {
        console.log(error);
        toast({
          title: 'Error ❌',
        });
      });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Tooltip>
        <DialogTrigger asChild>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              type="button"
              size="icon"
              className="shrink-0 text-muted-foreground hover:text-red-500"
            >
              <Trash2 className="h-4 w-4" />
              <span className="sr-only">Delete</span>
            </Button>
          </TooltipTrigger>
        </DialogTrigger>
        <TooltipContent>Delete</TooltipContent>
      </Tooltip>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-snug wrap-anywhere">
            Delete “{command.name || summarizeCommand(command.command)}”?
          </DialogTitle>
          <DialogDescription>This cannot be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onDelete}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
