import { useLineWrapping } from '@/lib/line-wrapping';
import { cn } from '@/lib/utils';
import { FilledValue, Parameter } from '@/types/parameter';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { searchKeymap } from '@codemirror/search';
import {
  Annotation,
  Compartment,
  EditorState,
  Range,
  Text,
  Transaction,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  keymap,
  lineNumbers,
  WidgetType,
} from '@codemirror/view';
import { useEffect, useRef } from 'react';
import { difference } from './difference';
import { nameColour, parameterHighlighting } from './parameters';
import { language, syntaxColours } from './syntax';

/** Links a value to its parameter, so that it can be clicked */
const PARAMETER_ATTRIBUTE = 'data-parameter';

/** Shows where a value will be, for parameters which have not been filled in yet */
class EmptyValue extends WidgetType {
  constructor(
    readonly label: string,
    readonly className: string,
    readonly parameter: number,
  ) {
    super();
  }

  eq(other: EmptyValue) {
    return (
      other.label === this.label &&
      other.className === this.className &&
      other.parameter === this.parameter
    );
  }

  /** Allows clicks to be handled by the editor */
  ignoreEvent() {
    return false;
  }

  toDOM() {
    const dom = document.createElement('span');
    dom.className = cn('cm-empty-value cursor-pointer', this.className);
    dom.setAttribute(PARAMETER_ATTRIBUTE, String(this.parameter));
    dom.textContent = this.label;
    return dom;
  }
}

function highlightValues(
  values: FilledValue[],
  parameters: Parameter[],
  activeParameter: number | null,
) {
  const decorations = values.map(
    ({ from, to, parameter }): Range<Decoration> => {
      const className = cn(
        parameterColour(parameters, parameter),
        parameter === activeParameter && 'cm-parameter-active',
      );
      if (from < to) {
        return Decoration.mark({
          class: cn('cm-parameter cursor-pointer', className),
          attributes: { [PARAMETER_ATTRIBUTE]: String(parameter) },
        }).range(from, to);
      }

      const label = parameters[parameter]?.name ?? 'blank';
      return Decoration.widget({
        widget: new EmptyValue(label, className, parameter),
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
  /** The parameter to outline the values of */
  activeParameter?: number | null;
  onClickParameter?: (parameter: number) => void;
  onDoubleClick?: (position: number) => void;
  /** The text can only be changed if this is provided */
  onChange?: (script: string) => void;
  label: string;
  className?: string;
}

export function ScriptViewer({
  script,
  values,
  parameters,
  activeParameter = null,
  onClickParameter,
  onDoubleClick,
  onChange,
  label,
  className,
}: ScriptViewerProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView>(null);
  const lineWrapping = useLineWrapping(viewRef);
  const dynamicRef = useRef(new Compartment());
  const callbacksRef = useRef({ onClickParameter, onDoubleClick, onChange });
  callbacksRef.current = { onClickParameter, onDoubleClick, onChange };

  function dynamicExtensions(doc: Text) {
    return [
      language(doc),
      values
        ? highlightValues(values, parameters, activeParameter)
        : parameterHighlighting,
    ];
  }

  useEffect(() => {
    const isEditable = onChange !== undefined;
    const doc = toText(script);
    const view = new EditorView({
      parent: parentRef.current!,
      doc,
      extensions: [
        lineNumbers(),
        dynamicRef.current.of(dynamicExtensions(doc)),
        syntaxColours,
        lineWrapping,
        EditorState.readOnly.of(!isEditable),
        EditorView.editable.of(isEditable),
        // Allows the script to be focused, so that it can be searched and scrolled
        EditorView.contentAttributes.of({ 'aria-label': label, tabindex: '0' }),
        history(),
        keymap.of([
          ...(isEditable ? defaultKeymap : []),
          ...historyKeymap,
          ...searchKeymap,
        ]),
        EditorView.domEventHandlers({
          // Not `dblclick`, since the first click on a value replaces its element
          mousedown(event, view) {
            const { onDoubleClick } = callbacksRef.current;
            if (event.detail !== 2 || !onDoubleClick) return false;

            const position = view.posAtCoords(
              { x: event.clientX, y: event.clientY },
              false,
            );
            onDoubleClick(position);
            event.preventDefault();
            return true;
          },
          click(event) {
            const parameter = (event.target as Element)
              .closest(`[${PARAMETER_ATTRIBUTE}]`)
              ?.getAttribute(PARAMETER_ATTRIBUTE);
            if (parameter) {
              callbacksRef.current.onClickParameter?.(Number(parameter));
            }
          },
        }),
        EditorView.updateListener.of((update) => {
          const isUser = !update.transactions.some((t) =>
            t.annotation(isExternal),
          );
          if (update.docChanged && isUser) {
            callbacksRef.current.onChange?.(update.state.doc.toString());
          }
        }),
      ],
    });
    viewRef.current = view;
    return () => view.destroy();
  }, []);

  useEffect(() => {
    const view = viewRef.current!;
    const doc = toText(script);
    view.dispatch({
      changes: difference(view.state.doc.toString(), doc.toString()),
      // The cursor may also be between two values which change, such as times
      selection:
        doc.length === view.state.doc.length ? view.state.selection : undefined,
      effects: dynamicRef.current.reconfigure(dynamicExtensions(doc)),
      annotations: [isExternal.of(true), Transaction.addToHistory.of(false)],
    });
  }, [script, values, parameters, activeParameter]);

  // Only when the active parameter changes, so that the script does not move while typing
  useEffect(() => {
    const view = viewRef.current!;
    const uses = values?.filter((v) => v.parameter === activeParameter) ?? [];
    if (uses.length === 0) return;

    const { scrollTop, clientHeight } = view.scrollDOM;
    const lines = uses.map((use) => view.lineBlockAt(use.from));
    const isVisible = lines.some(
      ({ top, bottom }) =>
        top >= scrollTop && bottom <= scrollTop + clientHeight,
    );
    if (!isVisible) {
      view.scrollDOM.scrollTop = lines[0].top - clientHeight / 3;
    }
  }, [activeParameter]);

  return <div ref={parentRef} className={className} />;
}

/** Marks changes which come from the `script` prop, rather than the user */
const isExternal = Annotation.define<boolean>();

function toText(script: string): Text {
  return EditorState.create({ doc: script }).doc;
}
