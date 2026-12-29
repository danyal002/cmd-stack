import { isScript } from '@/lib/utils';
import { WandSparkles } from 'lucide-react';
import { Button } from '../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface FormatButtonProps {
  text: string;
  onFormat: () => void;
}

export function FormatButton({ text, onFormat }: FormatButtonProps) {
  // Formatting can split a single command into lines, which would make it a script
  const canFormat = isScript(text);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Disabled buttons do not show tooltips themselves */}
        <span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onFormat}
            disabled={!canFormat}
            className="h-7 px-2 [&_svg]:size-3.5"
          >
            <WandSparkles />
            <span className="sr-only">Format</span>
          </Button>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {canFormat ? 'Format' : 'Format (only for scripts)'}
      </TooltipContent>
    </Tooltip>
  );
}
