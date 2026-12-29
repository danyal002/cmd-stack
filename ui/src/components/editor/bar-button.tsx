import { cn } from '@/lib/utils';
import { useWrapLines } from '@/lib/line-wrapping';
import { LucideIcon, WrapText } from 'lucide-react';
import { Button } from '../ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface BarButtonProps {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  /** Only provided for options which can be turned on and off */
  isOn?: boolean;
  className?: string;
}

/** An option for how a script is displayed */
export function BarButton({
  icon: Icon,
  label,
  onClick,
  isOn,
  className,
}: BarButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-pressed={isOn}
          onClick={onClick}
          className={cn(
            'h-7 px-2 [&_svg]:size-3.5',
            isOn === false && 'text-muted-foreground/60',
            isOn && 'bg-accent',
            className,
          )}
        >
          <Icon />
          <span className="sr-only">{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function WrapButton({ className }: { className?: string }) {
  const [wrapLines, setWrapLines] = useWrapLines();
  return (
    <BarButton
      icon={WrapText}
      label="Wrap long lines"
      isOn={wrapLines}
      onClick={() => setWrapLines(!wrapLines)}
      className={className}
    />
  );
}
