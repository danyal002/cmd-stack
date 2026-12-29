import { cn } from '@/lib/utils';
import { FilledCommand, Parameter } from '@/types/parameter';
import { useState } from 'react';
import { ScriptViewer } from '../editor/script-viewer';
import { Label } from '../ui/label';

interface ScriptViewProps {
  script: string;
  filled: FilledCommand;
  parameters: Parameter[];
}

export function ScriptView({ script, filled, parameters }: ScriptViewProps) {
  const [showOriginal, setShowOriginal] = useState(false);

  return (
    <div className="mb-4">
      <div className="mb-1 flex h-9 items-center justify-between">
        <Label>Script</Label>
        {parameters.length > 0 && (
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
        )}
      </div>
      <ScriptViewer
        script={showOriginal ? script : filled.command}
        values={showOriginal ? undefined : filled.values}
        parameters={parameters}
        className="[&_.cm-editor]:max-h-[60vh]"
      />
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
        'rounded-sm px-2.5 py-1 font-medium text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
        isActive && 'bg-background text-foreground shadow-sm',
      )}
    >
      {children}
    </button>
  );
}
