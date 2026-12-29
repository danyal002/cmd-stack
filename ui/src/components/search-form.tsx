'use client';

import { Kbd } from '@/components/ui/kbd';
import { Input } from '@/components/ui/input';
import { useShortcut } from '@/lib/shortcuts';
import { useSearch } from '@/use-command';
import { Search, X } from 'lucide-react';
import { startTransition, useRef, useState } from 'react';

interface SearchFormProps {}

export function SearchForm({}: SearchFormProps) {
  const [search, setSearch] = useSearch();
  const [input, setInput] = useState(search);
  const inputRef = useRef<HTMLInputElement>(null);

  useShortcut('k', () => inputRef.current?.select());

  function updateSearch(value: string) {
    setInput(value);

    // avoid blocking the UI, this will trigger a refresh on the commands
    startTransition(() => {
      setSearch(value);
    });
  }

  function onClear() {
    updateSearch('');
    inputRef.current?.focus();
  }

  const checkKeyDown = (e: { key: string; preventDefault: () => void }) => {
    if (e.key === 'Enter') e.preventDefault();
  };

  return (
    <form>
      <div className="relative">
        <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          ref={inputRef}
          autoCapitalize="off"
          autoCorrect="off"
          value={input}
          onChange={(e) => updateSearch(e.target.value)}
          placeholder="Search"
          className="peer px-8"
          onKeyDown={checkKeyDown}
        />
        {!input && (
          <Kbd
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 peer-focus:hidden"
          >
            ⌘ K
          </Kbd>
        )}
        {input && (
          <button
            type="button"
            onClick={onClear}
            className="absolute right-2 top-2.5 rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" />
            <span className="sr-only">Clear search</span>
          </button>
        )}
      </div>
    </form>
  );
}
