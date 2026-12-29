import { cn } from '@/lib/utils';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import {
  bracketMatching,
  HighlightStyle,
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { Annotation, Compartment, EditorState, Text } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  keymap,
  lineNumbers,
  placeholder as placeholderExtension,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { useEffect, useRef } from 'react';
import { parameters } from './parameters';

const highlightStyle = HighlightStyle.define([
  { tag: tags.comment, class: 'cm-syntax-comment' },
  { tag: [tags.string, tags.special(tags.string)], class: 'cm-syntax-string' },
  { tag: [tags.keyword, tags.operatorKeyword], class: 'cm-syntax-keyword' },
  { tag: [tags.number, tags.bool, tags.null], class: 'cm-syntax-number' },
  {
    tag: [tags.standard(tags.name), tags.function(tags.variableName)],
    class: 'cm-syntax-function',
  },
]);

const shellLanguage = StreamLanguage.define(shell);

function isPython(doc: Text): boolean {
  return /^#!.*python/.test(doc.line(1).text);
}

/** The parts which depend on the text */
function dynamicExtensions(doc: Text) {
  return [
    // A single command does not need line numbers
    doc.lines > 1 ? lineNumbers() : [],
    isPython(doc) ? [python(), indentUnit.of('    ')] : shellLanguage,
  ];
}

/** Marks changes which come from the `value` prop, rather than the user */
const isExternal = Annotation.define<boolean>();

interface ScriptEditorProps {
  value: string;
  onChange: (value: string) => void;
  /** Describes the editor to screen readers */
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}

export function ScriptEditor({
  value,
  onChange,
  label,
  placeholder = '',
  autoFocus = false,
  className,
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
        syntaxHighlighting(highlightStyle),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': label }),
        placeholderExtension(placeholder),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          indentWithTab,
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

  return <div ref={parentRef} className={cn('script-editor', className)} />;
}
