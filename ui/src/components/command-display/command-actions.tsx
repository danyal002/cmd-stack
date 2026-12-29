import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { toast } from '@/hooks/use-toast';
import { cn, isScript, isShellScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { DefaultTerminal, TERMINAL_NAMES } from '@/types/config';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { ChevronDown, Copy, Play, SquareTerminal } from 'lucide-react';

const RUN_BUTTON_CLASS_NAME =
  'h-7 bg-brand px-2 text-slate-900 hover:bg-brand/85 [&_svg]:size-3.5';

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
  const terminal =
    TERMINAL_NAMES[settings.default_terminal ?? DefaultTerminal.Terminal];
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
    <div className="flex shrink-0 items-center gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onCopy}
            className="h-7 px-2 [&_svg]:size-3.5"
          >
            <Copy />
            <span className="sr-only">Copy</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy</TooltipContent>
      </Tooltip>
      <div className="flex">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              onClick={() => onRun('New')}
              className={cn(
                RUN_BUTTON_CLASS_NAME,
                canUseCurrentShell && 'rounded-r-none',
              )}
            >
              <Play className="fill-current" />
              <span className="sr-only">Run in {terminal}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Run in {terminal}</TooltipContent>
        </Tooltip>
        {canUseCurrentShell && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                className={cn(
                  RUN_BUTTON_CLASS_NAME,
                  'rounded-l-none border-l border-slate-900/20 px-1',
                )}
              >
                <ChevronDown />
                <span className="sr-only">More ways to run</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => onRun('New')}
                className="cursor-pointer"
              >
                <Play />
                Run in new shell
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => onRun('Current')}
                className="cursor-pointer"
              >
                <SquareTerminal />
                Run in current shell
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
