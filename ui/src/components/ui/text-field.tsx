import { cn } from '@/lib/utils';
import { useId, useState } from 'react';

const MAX_SUGGESTIONS = 6;

/** The best suggestions come first. The current value is not suggested */
function findSuggestions(options: string[], value: string): string[] {
  const query = value.trim().toLowerCase();
  const matches = options.filter(
    (option) => option !== value.trim() && option.toLowerCase().includes(query),
  );
  const isPrefix = (option: string) => option.toLowerCase().startsWith(query);
  return [
    ...matches.filter(isPrefix),
    ...matches.filter((option) => !isPrefix(option)),
  ].slice(0, MAX_SUGGESTIONS);
}

interface TextFieldProps extends Omit<
  React.ComponentProps<'textarea'>,
  'value' | 'onChange' | 'ref'
> {
  value: string;
  onChange: (value: string) => void;
  /** Called when pressing enter, unless it is used for a line break or suggestion */
  onEnter: () => void;
  /** Allows line breaks to be added using shift + enter */
  isMultiline?: boolean;
  /** Suggested while typing */
  options?: string[];
}

/** A text field without a border, which grows to fit its text */
export function TextField({
  value,
  onChange,
  onEnter,
  isMultiline = false,
  options = [],
  className,
  onBlur,
  onKeyDown,
  ...props
}: TextFieldProps) {
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const suggestions = isOpen ? findSuggestions(options, value) : [];
  const hasSuggestions = suggestions.length > 0;

  function changeValue(newValue: string) {
    if (!isMultiline) newValue = newValue.replace(/\n/g, ' ');
    onChange(newValue);
    setIsOpen(newValue.trim() !== '');

    // Prefer what already exists if only the case is different
    const [first] = findSuggestions(options, newValue);
    const isSame = first?.toLowerCase() === newValue.trim().toLowerCase();
    setSelected(isSame ? 0 : null);
  }

  function choose(suggestion: string) {
    onChange(suggestion);
    setIsOpen(false);
    setSelected(null);
  }

  function moveSelection(offset: 1 | -1) {
    const { length } = findSuggestions(options, value);
    if (length === 0) return;
    setIsOpen(true);
    setSelected((current) => {
      if (current === null) return offset === 1 ? 0 : length - 1;
      return (current + offset + length) % length;
    });
  }

  /** Returns whether the key was used */
  function onSuggestionKey(e: React.KeyboardEvent): boolean {
    if (options.length === 0) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      moveSelection(e.key === 'ArrowDown' ? 1 : -1);
      return true;
    }
    if (!hasSuggestions) return false;
    if (e.key === 'Escape') {
      setIsOpen(false);
      setSelected(null);
      return true;
    }
    const isChoosing = e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey);
    if (isChoosing && selected !== null) {
      choose(suggestions[selected]);
      return true;
    }
    return false;
  }

  return (
    <div className="relative">
      <textarea
        rows={1}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        {...(options.length > 0 && {
          role: 'combobox',
          'aria-autocomplete': 'list',
          'aria-expanded': hasSuggestions,
          'aria-controls': listId,
          'aria-activedescendant':
            hasSuggestions && selected !== null
              ? `${listId}-${selected}`
              : undefined,
        })}
        {...props}
        value={value}
        onChange={(e) => changeValue(e.target.value)}
        onBlur={(e) => {
          setIsOpen(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          // Enter is also used to choose a suggestion in some languages
          if (e.nativeEvent.isComposing) return;
          if (onSuggestionKey(e)) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          if (e.key === 'Enter' && !(isMultiline && e.shiftKey)) {
            e.preventDefault();
            onEnter();
          }
          onKeyDown?.(e);
        }}
        ref={(textarea) => {
          if (!textarea) return;
          textarea.style.height = '0px';
          textarea.style.height = `${textarea.scrollHeight}px`;
        }}
        className={cn(
          'block w-full resize-none overflow-hidden rounded-sm bg-transparent px-1.5 py-0.5 text-left break-words whitespace-pre-wrap text-foreground outline-hidden placeholder:font-normal placeholder:text-muted-foreground/60 focus:ring-1 focus:ring-ring',
          className,
        )}
      />
      {hasSuggestions && (
        <ul
          id={listId}
          role="listbox"
          className="absolute top-full left-0 z-20 mt-1 max-w-full min-w-48 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === selected}
              // Keep the focus in the text field
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(suggestion)}
              className={cn(
                'cursor-pointer truncate rounded-sm px-2 py-1 hover:bg-accent',
                index === selected && 'bg-accent text-accent-foreground',
              )}
            >
              {suggestion}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
