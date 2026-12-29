import { cn } from '@/lib/utils';
import { LucideIcon, ScrollText, Star, X } from 'lucide-react';

export interface Filters {
  scripts: boolean;
  favourites: boolean;
}

export const NO_FILTERS: Filters = { scripts: false, favourites: false };

interface ListFiltersProps {
  filters: Filters;
  onChange: (filters: Filters) => void;
  /** Shown as a filter which can be removed */
  tag?: string;
  onClearTag: () => void;
}

export function ListFilters({
  filters,
  onChange,
  tag,
  onClearTag,
}: ListFiltersProps) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <FilterButton
        icon={ScrollText}
        isActive={filters.scripts}
        onClick={() => onChange({ ...filters, scripts: !filters.scripts })}
      >
        Scripts
      </FilterButton>
      <FilterButton
        icon={Star}
        isActive={filters.favourites}
        onClick={() =>
          onChange({ ...filters, favourites: !filters.favourites })
        }
      >
        Favourites
      </FilterButton>
      {tag && (
        <FilterButton icon={X} isActive onClick={onClearTag}>
          <span className="sr-only">Clear tag</span>
          <span className="max-w-40 truncate">{tag}</span>
        </FilterButton>
      )}
    </div>
  );
}

interface FilterButtonProps {
  icon: LucideIcon;
  isActive: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function FilterButton({
  icon: Icon,
  isActive,
  onClick,
  children,
}: FilterButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(
        'flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
        isActive
          ? 'border-transparent bg-foreground text-background'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <Icon className={cn('size-3', isActive && 'fill-current/20')} />
      {children}
    </button>
  );
}
