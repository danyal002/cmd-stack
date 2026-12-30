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
import { clearError, showError } from '@/lib/notifications';
import { cn, isScript, isShellScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { DefaultTerminal, TERMINAL_NAMES } from '@/types/config';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { Check, ChevronDown, Copy, Play, SquareTerminal } from 'lucide-react';
import { useEffect, useState } from 'react';

const RUN_BUTTON_CLASS_NAME =
  'h-7 bg-brand px-2 text-slate-900 hover:bg-brand/85 [&_svg]:size-3.5';

const COPY_ERROR = 'The command could not be copied';
const RUN_ERROR = 'The command could not be run';

interface CommandActionsProps {
  command: Command;
  /** The command after replacing the parameters */
  generatedCommand: string;
  /**
   * Whether the parameters are up to date. They are out of date for a moment after each change,
   * which is too short to show, but using the previous values could be harmful.
   */
  isCurrent: boolean;
  /** Returns the command to run instead, if it has to be different from `generatedCommand` */
  onBeforeRun: () => Promise<string | null>;
  /** Whether the parameters cannot be replaced */
  isInvalid: boolean;
}

export function CommandActions({
  command,
  generatedCommand,
  isCurrent,
  onBeforeRun,
  isInvalid,
}: CommandActionsProps) {
  const [settings] = useSettings();
  const terminal =
    TERMINAL_NAMES[settings.default_terminal ?? DefaultTerminal.Terminal];
  const canUseCurrentShell =
    isScript(generatedCommand) && isShellScript(generatedCommand);

  /** Used to show that it was copied, and to restart the timer when copying again */
  const [copyCount, setCopyCount] = useState(0);
  const isCopied = copyCount > 0;
  useEffect(() => {
    if (copyCount === 0) return;
    const timeout = setTimeout(() => setCopyCount(0), 1500);
    return () => clearTimeout(timeout);
  }, [copyCount]);

  function onUseCommand() {
    invoke('update_command_last_used', {
      commandId: command.id,
    }).catch((error) =>
      showError('The last used time could not be updated', error),
    );
  }

  async function onCopy() {
    if (!isCurrent) return;
    try {
      await navigator.clipboard.writeText(generatedCommand);
    } catch (error) {
      showError(COPY_ERROR, error);
      return;
    }
    clearError(COPY_ERROR);
    setCopyCount((count) => count + 1);
    onUseCommand();
  }

  async function onRun(shell: 'New' | 'Current') {
    if (!isCurrent) return;
    try {
      await invoke('execute_in_terminal', {
        command: (await onBeforeRun()) ?? generatedCommand,
        name: command.name,
        shell,
      });
    } catch (error) {
      showError(RUN_ERROR, error);
      return;
    }
    clearError(RUN_ERROR);
    onUseCommand();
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
            disabled={isInvalid}
            className="h-7 px-2 [&_svg]:size-3.5"
          >
            {isCopied ? <Check /> : <Copy />}
            <span className="sr-only">Copy</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy</TooltipContent>
      </Tooltip>
      <span role="status" className="sr-only">
        {isCopied && 'Copied'}
      </span>
      <div className="flex">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              onClick={() => onRun('New')}
              disabled={isInvalid}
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
                disabled={isInvalid}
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
