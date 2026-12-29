import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from '@/hooks/use-toast';
import { isScript, isShellScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { TERMINAL_NAMES } from '@/types/config';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { ChevronDown, Copy, Play } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface CommandActionsProps {
  command: Command;
  /** The command after replacing the parameters */
  generatedCommand: string;
}

export function CommandActions({
  command,
  generatedCommand,
}: CommandActionsProps) {
  const [settings] = useSettings();
  const terminal = TERMINAL_NAMES[settings.default_terminal];
  const canUseCurrentShell =
    isScript(generatedCommand) && isShellScript(generatedCommand);

  function onUseCommand() {
    invoke('update_command_last_used', {
      commandId: command.id,
    }).catch((error) => {
      console.error(error);
      toast({
        title: `An error occurred whilst updating metadata. Please refer to logs. ❌`,
      });
    });
  }

  function onCopy() {
    navigator.clipboard.writeText(generatedCommand);
    toast({
      title: 'Copied to clipboard ✅',
    });

    onUseCommand();
  }

  function onRun(shell: 'New' | 'Current') {
    invoke('execute_in_terminal', {
      command: generatedCommand,
      name: command.name,
      shell,
    })
      .then(() => {
        onUseCommand();
      })
      .catch((error) => {
        console.error(error);
        toast({
          title: `${error} ❌`,
        });
      });
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <div className="flex">
        <Button
          type="button"
          size="sm"
          onClick={() => onRun('New')}
          className={canUseCurrentShell ? 'rounded-r-none' : undefined}
        >
          <Play />
          <span>
            Run<span className="hidden @md:inline"> in {terminal}</span>
          </span>
        </Button>
        {canUseCurrentShell && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                className="rounded-l-none border-l border-primary-foreground/30 px-1.5"
              >
                <ChevronDown />
                <span className="sr-only">More ways to run</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-72">
              <DropdownMenuItem
                onClick={() => onRun('Current')}
                className="flex-col items-start gap-1"
              >
                Run in current shell
                <span className="text-xs text-muted-foreground">
                  Keeps changes to the directory and variables. If the script
                  exits, so does your shell.
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={onCopy}
          >
            <Copy />
            <span className="sr-only">Copy command</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy command</TooltipContent>
      </Tooltip>
    </div>
  );
}
