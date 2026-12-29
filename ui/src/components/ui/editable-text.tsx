import { cn } from '@/lib/utils';
import { useRef, useState } from 'react';

interface EditableTextProps {
  value: string;
  onSave: (value: string) => void;
  /** Describes the text to screen readers. ex. "Name" */
  label: string;
  placeholder: string;
  /** Allows line breaks to be added using shift + enter */
  isMultiline?: boolean;
  /** Applied to both the text and the input, so that nothing moves when editing */
  className?: string;
  children: React.ReactNode;
}

/** Text which can be clicked to edit it. It is saved by pressing enter or clicking elsewhere */
export function EditableText({
  value,
  onSave,
  label,
  placeholder,
  isMultiline = false,
  className,
  children,
}: EditableTextProps) {
  /** Null if not editing */
  const [draft, setDraft] = useState<string | null>(null);
  const isDone = useRef(false);

  function edit() {
    isDone.current = false;
    setDraft(value);
  }

  function finish(shouldSave: boolean) {
    // Removing the input also blurs it
    if (isDone.current) return;
    isDone.current = true;

    const newValue = (draft ?? '').trim();
    if (shouldSave && newValue !== value.trim()) onSave(newValue);
    setDraft(null);
  }

  const boxClassName = cn(
    'block w-full rounded-sm px-1.5 py-0.5 text-left break-words whitespace-pre-wrap',
    className,
  );

  if (draft === null) {
    return (
      <button
        type="button"
        title={`Edit ${label.toLowerCase()}`}
        onClick={edit}
        className={cn(
          boxClassName,
          'cursor-text hover:bg-accent focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
        )}
      >
        {children}
      </button>
    );
  }

  return (
    <textarea
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      rows={1}
      autoFocus
      autoCapitalize="off"
      autoCorrect="off"
      onFocus={(e) => e.target.select()}
      onChange={(e) =>
        setDraft(
          isMultiline ? e.target.value : e.target.value.replace(/\n/g, ' '),
        )
      }
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        // Enter is also used to choose a suggestion in some languages
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.stopPropagation();
          finish(false);
        } else if (e.key === 'Enter' && !(isMultiline && e.shiftKey)) {
          e.preventDefault();
          finish(true);
        }
      }}
      ref={(textarea) => {
        if (!textarea) return;
        textarea.style.height = '0px';
        textarea.style.height = `${textarea.scrollHeight}px`;
      }}
      className={cn(
        boxClassName,
        'min-w-48 resize-none overflow-hidden bg-transparent text-foreground outline-hidden ring-1 ring-ring placeholder:text-muted-foreground',
      )}
    />
  );
}
