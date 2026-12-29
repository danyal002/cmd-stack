import { cn } from '@/lib/utils';

export function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'rounded-sm border bg-muted px-1.5 py-0.5 font-sans text-xs text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}
