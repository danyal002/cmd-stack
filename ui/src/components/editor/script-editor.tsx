import { Button } from '@/components/ui/button';
import { clearError, showError } from '@/lib/notifications';
import { formatScript } from '@/lib/format';
import { cn, isScript } from '@/lib/utils';
import { FilledCommand } from '@/types/parameter';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentLess,
  indentMore,
} from '@codemirror/commands';
import { bracketMatching } from '@codemirror/language';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  Text,
  StateCommand,
} from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  keymap,
  lineNumbers,
  placeholder as placeholderExtension,
} from '@codemirror/view';
import { WandSparkles } from 'lucide-react';
import { useEffect, useImperativeHandle, useRef } from 'react';
import { CodeBar } from './code-bar';
import { parameters, selectionInTemplate } from './parameters';
import { isPython, language, syntaxColours } from './syntax';

/** For a single command, tab moves to the next field instead */
function ifScript(command: StateCommand): StateCommand {
  return (target) => target.state.doc.lines > 1 && command(target);
}

/** The parts which depend on the text */
function dynamicExtensions(doc: Text) {
  return [
    // A single command does not need line numbers
    doc.lines > 1 ? lineNumbers() : [],
    language(doc),
  ];
}

/** Marks changes which come from the `value` prop, rather than the user */
const isExternal = Annotation.define<boolean>();

/** Only replaces the part which is different, so that the cursor stays in place */
function difference(before: string, after: string) {
  let start = 0;
  while (start < before.length && before[start] === after[start]) start++;

  let end = 0;
  const maxEnd = Math.min(before.length, after.length) - start;
  while (
    end < maxEnd &&
    before[before.length - 1 - end] === after[after.length - 1 - end]
  ) {
    end++;
  }

  return {
    from: start,
    to: before.length - end,
    insert: after.slice(start, after.length - end),
  };
}

interface ScriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Describes the editor to screen readers */
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  /** Whether this is part of a box which has its own bar */
  isEmbedded?: boolean;
  ref?: React.Ref<ScriptEditorHandle>;
}

const FORMAT_ERROR = 'The script could not be formatted';

export interface ScriptEditorHandle {
  focus: () => void;
  /** Places the cursor at a position in the command that was made from this text */
  focusAt: (filled: FilledCommand, position: number) => void;
  format: () => void;
}

export function ScriptEditor({
  value,
  onChange,
  label,
  placeholder = '',
  autoFocus = false,
  className,
  isEmbedded = false,
  ref,
}: ScriptEditorProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const dynamic = new Compartment();
    const doc = EditorState.create({ doc: value }).doc;

    const view = new EditorView({
      parent: parentRef.current!,
      doc,
      extensions: [
        dynamic.of(dynamicExtensions(doc)),
        parameters,
        history(),
        drawSelection(),
        bracketMatching(),
        closeBrackets(),
        highlightSelectionMatches(),
        syntaxColours,
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({
          // Otherwise, dialogs skip the editor when using shift+tab
          tabindex: '0',
          'aria-label': label,
        }),
        placeholderExtension(placeholder),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          {
            key: 'Tab',
            run: ifScript(indentMore),
            shift: ifScript(indentLess),
          },
        ]),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;

          const { doc: oldDoc } = update.startState;
          const { doc: newDoc } = update.state;
          if (
            oldDoc.lines > 1 !== newDoc.lines > 1 ||
            isPython(oldDoc) !== isPython(newDoc)
          ) {
            update.view.dispatch({
              effects: dynamic.reconfigure(dynamicExtensions(newDoc)),
            });
          }
          if (!update.transactions.some((t) => t.annotation(isExternal))) {
            onChangeRef.current(newDoc.toString());
          }
        }),
      ],
    });
    viewRef.current = view;
    if (autoFocus) view.focus();

    return () => view.destroy();
  }, []);

  useEffect(() => {
    const view = viewRef.current!;
    if (value === view.state.doc.toString()) return;

    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: value },
      annotations: isExternal.of(true),
    });
  }, [value]);

  async function onFormat() {
    const view = viewRef.current!;
    const { doc } = view.state;
    try {
      const formatted = await formatScript(doc.toString());
      clearError(FORMAT_ERROR);
      // Do not overwrite anything that was typed in the meantime
      if (view.state.doc === doc) {
        view.dispatch({ changes: difference(doc.toString(), formatted) });
      }
    } catch (error) {
      showError(FORMAT_ERROR, error);
    }
    view.focus();
  }

  useImperativeHandle(ref, () => ({
    // The editor may still be hidden
    focus: () => requestAnimationFrame(() => viewRef.current?.focus()),
    focusAt: (filled, position) =>
      requestAnimationFrame(() => {
        const view = viewRef.current;
        if (!view) return;
        const { anchor, head } = selectionInTemplate(
          view.state,
          filled,
          position,
        );
        view.focus();
        view.dispatch({
          selection: { anchor, head },
          effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
        });
      }),
    format: onFormat,
  }));

  if (isEmbedded) return <div ref={parentRef} className={className} />;

  return (
    <div className={cn('script-editor', className)}>
      {isScript(value) && (
        <CodeBar>
          <Button type="button" variant="ghost" size="sm" onClick={onFormat}>
            <WandSparkles />
            Format
          </Button>
        </CodeBar>
      )}
      <div ref={parentRef} />
    </div>
  );
}
