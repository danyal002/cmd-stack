import { cn } from '@/lib/utils';
import { FilledValue, Parameter } from '@/types/parameter';
import { searchKeymap } from '@codemirror/search';
import { Compartment, EditorState, Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  lineNumbers,
  WidgetType,
} from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { nameColour, parameterHighlighting } from './parameters';
import { language, syntaxColours } from './syntax';

/** Shows where a value will be, for parameters which have not been filled in yet */
class EmptyValue extends WidgetType {
  constructor(
    readonly label: string,
    readonly colour: string | undefined,
  ) {
    super();
  }

  eq(other: EmptyValue) {
    return other.label === this.label && other.colour === this.colour;
  }

  toDOM() {
    const dom = document.createElement('span');
    dom.className = cn('cm-empty-value', this.colour);
    dom.textContent = this.label;
    return dom;
  }
}

function highlightValues(values: FilledValue[], parameters: Parameter[]) {
  const decorations = values.map(
    ({ from, to, parameter }): Range<Decoration> => {
      const colour = parameterColour(parameters, parameter);
      if (from < to)
        return Decoration.mark({ class: cn('cm-parameter', colour) }).range(
          from,
          to,
        );

      const label = parameters[parameter]?.name ?? 'blank';
      return Decoration.widget({
        widget: new EmptyValue(label, colour),
        side: 1,
      }).range(from);
    },
  );
  return EditorView.decorations.of(Decoration.set(decorations, true));
}

/** Matches the colour that the parameter has in the editor */
export function parameterColour(
  parameters: Parameter[],
  index: number,
): string | undefined {
  if (!parameters[index]?.name) return undefined;
  return nameColour(parameters.slice(0, index).filter((p) => p.name).length);
}

interface ScriptViewerProps {
  script: string;
  /** The values in the script. If not provided, the parameters are highlighted instead */
  values?: FilledValue[];
  parameters: Parameter[];
  className?: string;
}

export function ScriptViewer({
  script,
  values,
  parameters,
  className,
}: ScriptViewerProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>(null);
  const dynamicRef = useRef(new Compartment());

  function dynamicExtensions(doc: EditorState['doc']) {
    return [
      language(doc),
      values ? highlightValues(values, parameters) : parameterHighlighting,
    ];
  }

  useEffect(() => {
    const { doc } = EditorState.create({ doc: script });
    const view = new EditorView({
      parent: parentRef.current!,
      doc,
      extensions: [
        dynamicRef.current.of(dynamicExtensions(doc)),
        lineNumbers(),
        syntaxColours,
        EditorView.lineWrapping,
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        // Allows the script to be focused, so that it can be searched and scrolled
        EditorView.contentAttributes.of({
          'aria-label': 'Script',
          tabindex: '0',
        }),
        keymap.of(searchKeymap),
      ],
    });
    viewRef.current = view;
    return () => view.destroy();
  }, []);

  useEffect(() => {
    const view = viewRef.current!;
    const { doc } = EditorState.create({ doc: script });
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: doc },
      effects: dynamicRef.current.reconfigure(dynamicExtensions(doc)),
    });
  }, [script, values, parameters]);

  return <div ref={parentRef} className={cn('script-editor', className)} />;
}
