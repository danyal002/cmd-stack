import { cn } from '@/lib/utils';
import { useRef, useState } from 'react';
import { TextField } from './text-field';

interface EditableTextProps {
  value: string;
  onSave: (value: string) => void;
  /** Describes the text to screen readers. ex. "Name" */
  label: string;
  placeholder: string;
  /** Allows line breaks to be added using shift + enter */
  isMultiline?: boolean;
  /** Suggested while typing */
  options?: string[];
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
  options,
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

  if (draft === null) {
    return (
      <button
        type="button"
        title={`Edit ${label.toLowerCase()}`}
        onClick={edit}
        className={cn(
          'block w-full cursor-text rounded-sm px-1.5 py-0.5 text-left break-words whitespace-pre-wrap hover:bg-accent focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden',
          className,
        )}
      >
        {children}
      </button>
    );
  }

  return (
    <TextField
      aria-label={label}
      placeholder={placeholder}
      value={draft}
      onChange={setDraft}
      onEnter={() => finish(true)}
      isMultiline={isMultiline}
      options={options}
      autoFocus
      onFocus={(e) => e.target.select()}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        finish(false);
      }}
      className={cn('min-w-48', className, 'text-foreground')}
    />
  );
}
