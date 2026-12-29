import { cn } from '@/lib/utils';
import { LucideIcon } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';

interface SidebarItemProps extends React.ComponentProps<'button'> {
  title: string;
  icon: LucideIcon;
  count?: number;
  isActive?: boolean;
  isCollapsed: boolean;
}

/** Other props are applied to the button, so that this can be used to open a dialog */
export function SidebarItem({
  title,
  icon: Icon,
  count,
  isActive = false,
  isCollapsed,
  ...props
}: SidebarItemProps) {
  const button = (
    <button
      type="button"
      aria-current={isActive || undefined}
      {...props}
      className={cn(
        sidebarRowClassName(isActive),
        'gap-2.5 px-2.5 font-medium',
        isCollapsed && 'justify-center px-0',
      )}
    >
      <Icon className="size-4 shrink-0" />
      <span className={cn('truncate', isCollapsed && 'sr-only')}>{title}</span>
      {!isCollapsed && count !== undefined && <SidebarCount count={count} />}
    </button>
  );
  if (!isCollapsed) return button;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="right">
        {title}
        {count !== undefined && ` (${count})`}
      </TooltipContent>
    </Tooltip>
  );
}

export function SidebarCount({ count }: { count: number }) {
  return (
    <span className="ml-auto pl-2 text-xs font-normal text-muted-foreground tabular-nums">
      {count}
    </span>
  );
}

export function sidebarRowClassName(isActive: boolean): string {
  return cn(
    'flex h-8 w-full items-center rounded-md text-sm hover:bg-accent focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
    isActive ? 'bg-accent text-accent-foreground' : 'text-foreground/80',
  );
}
