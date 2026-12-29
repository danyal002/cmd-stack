import { cn, isScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { FilledCommand, Parameter } from '@/types/parameter';
import { useState } from 'react';
import { CodeBar } from '../editor/code-bar';
import { ScriptViewer } from '../editor/script-viewer';
import { CommandActions } from './command-actions';

interface CommandBoxProps {
  command: Command;
  filled: FilledCommand;
  /** Called when a single command is changed before running it. Scripts cannot be changed */
  onChange: (text: string) => void;
  parameters: Parameter[];
  activeParameter: number | null;
  onClickParameter: (parameter: number) => void;
}

/** Shows a command, and the actions to use it */
export function CommandBox({
  command,
  filled,
  onChange,
  parameters,
  activeParameter,
  onClickParameter,
}: CommandBoxProps) {
  const [showOriginal, setShowOriginal] = useState(false);
  const isEditable = !isScript(command.command);

  return (
    <div className="script-editor">
      <CodeBar>
        {parameters.length > 0 ? (
          <div className="flex rounded-md bg-muted p-0.5 text-xs">
            <ToggleButton
              isActive={!showOriginal}
              onClick={() => setShowOriginal(false)}
            >
              Filled in
            </ToggleButton>
            <ToggleButton
              isActive={showOriginal}
              onClick={() => setShowOriginal(true)}
            >
              Original
            </ToggleButton>
          </div>
        ) : (
          <span className="px-1 text-xs font-medium text-muted-foreground">
            {isEditable ? 'Command' : 'Script'}
          </span>
        )}
        <CommandActions command={command} generatedCommand={filled.command} />
      </CodeBar>
      {showOriginal ? (
        <ScriptViewer
          key="original"
          label="Original command"
          script={command.command}
          parameters={parameters}
          className="[&_.cm-editor]:max-h-[45vh]"
        />
      ) : (
        <ScriptViewer
          key="filled"
          label="Command to run"
          script={filled.command}
          values={filled.values}
          parameters={parameters}
          activeParameter={activeParameter}
          onClickParameter={onClickParameter}
          onChange={isEditable ? onChange : undefined}
          className="[&_.cm-editor]:max-h-[45vh]"
        />
      )}
    </div>
  );
}

interface ToggleButtonProps {
  isActive: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function ToggleButton({ isActive, onClick, children }: ToggleButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(
        'whitespace-nowrap rounded-sm px-2.5 py-1 font-medium text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
        isActive && 'bg-background text-foreground shadow-sm',
      )}
    >
      {children}
    </button>
  );
}
