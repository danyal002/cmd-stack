import {
  describeGenerated,
  FilledCommand,
  ParameterType,
  ParameterUsage,
} from '@/types/parameter';
import {
  autocompletion,
  Completion,
  CompletionContext,
  snippet,
} from '@codemirror/autocomplete';
import { setDiagnostics } from '@codemirror/lint';
import {
  EditorState,
  Extension,
  StateEffect,
  StateField,
} from '@codemirror/state';
import {
  Decoration,
  EditorView,
  hoverTooltip,
  ViewPlugin,
  ViewUpdate,
  tooltips,
} from '@codemirror/view';
import { invoke } from '@tauri-apps/api/core';

const ANALYSIS_DELAY_MS = 150;
/** The number of `.cm-parameter-N` colours in index.css */
const NAME_COLOURS = 6;

const setUsages = StateEffect.define<ParameterUsage[]>();

const usagesField = StateField.define<ParameterUsage[]>({
  create: () => [],
  update(usages, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setUsages)) return effect.value;
    }
    if (!transaction.docChanged) return usages;

    // Keep the highlighting in place until the new text has been analyzed
    const { changes } = transaction;
    return usages
      .map((usage) => ({
        ...usage,
        from: changes.mapPos(usage.from, 1),
        to: changes.mapPos(usage.to, -1),
      }))
      .filter((usage) => usage.from < usage.to);
  },
});

const analyzer = ViewPlugin.fromClass(
  class {
    timeout: ReturnType<typeof setTimeout> | undefined;

    constructor(readonly view: EditorView) {
      this.schedule(0);
    }

    update(update: ViewUpdate) {
      if (update.docChanged) this.schedule(ANALYSIS_DELAY_MS);
    }

    destroy() {
      clearTimeout(this.timeout);
      this.timeout = undefined;
    }

    schedule(delay: number) {
      clearTimeout(this.timeout);
      this.timeout = setTimeout(() => this.analyze(), delay);
    }

    async analyze() {
      const { doc } = this.view.state;
      const usages = await invoke<ParameterUsage[]>('analyze_parameters', {
        command: doc.toString(),
      }).catch((error) => {
        console.error(error);
        return null;
      });

      // The text may have changed, or the editor may have closed, in the meantime
      if (!usages || !this.timeout || this.view.state.doc !== doc) return;

      this.view.dispatch({ effects: setUsages.of(usages) });
      this.view.dispatch(
        setDiagnostics(
          this.view.state,
          usages.flatMap(({ from, to, problem }) =>
            problem ? [{ from, to, ...problem }] : [],
          ),
        ),
      );
    }
  },
);

function names(usages: ParameterUsage[]): string[] {
  return [...new Set(usages.flatMap((usage) => usage.parameter?.name ?? []))];
}

/** The class for the colour of a named parameter, given its position in the names */
export function nameColour(index: number): string {
  return `cm-parameter-${index % NAME_COLOURS}`;
}

const highlighter = EditorView.decorations.compute(
  [usagesField, 'selection'],
  (state) => {
    const usages = state.field(usagesField);
    const allNames = names(usages);
    const { head } = state.selection.main;
    const activeName = usages.find(
      (usage) => usage.from <= head && head <= usage.to,
    )?.parameter?.name;

    return Decoration.set(
      usages.map(({ from, to, is_definition, parameter }) => {
        const classes = ['cm-parameter'];
        const name = parameter?.name;
        if (name) {
          classes.push(nameColour(allNames.indexOf(name)));
          if (is_definition) classes.push('cm-parameter-definition');
          if (name === activeName) classes.push('cm-parameter-active');
        }
        return Decoration.mark({ class: classes.join(' ') }).range(from, to);
      }),
    );
  },
);

const nameTooltip = hoverTooltip((view, position) => {
  const usages = view.state.field(usagesField);
  const usage = usages.find((u) => u.from <= position && position <= u.to);
  const parameter = usage?.parameter;
  if (!usage || !parameter?.name) return null;

  const uses = usages.filter((u) => u.parameter?.name === parameter.name);
  const definition = uses.find((u) => u.is_definition);

  const lines = [describe(parameter)];
  if (definition && definition !== usage) {
    const { number } = view.state.doc.lineAt(definition.from);
    lines.push(`Defined on line ${number}`);
  }
  lines.push(uses.length === 1 ? 'Used once' : `Used ${uses.length} times`);

  return {
    pos: usage.from,
    end: usage.to,
    above: true,
    create() {
      const dom = document.createElement('div');
      dom.className = 'cm-parameter-tooltip';
      const title = dom.appendChild(document.createElement('strong'));
      title.textContent = parameter.name;
      for (const line of lines) {
        dom.appendChild(document.createElement('div')).textContent = line;
      }
      return { dom };
    },
  };
});

function describe(parameter: NonNullable<ParameterUsage['parameter']>): string {
  switch (parameter.type) {
    case ParameterType.Default:
      return `Default: ${parameter.data.value}`;
    case ParameterType.Blank:
      return 'No default value';
    case ParameterType.Choice:
      return `One of: ${parameter.data.options.join(', ')}`;
    default:
      return describeGenerated(parameter);
  }
}

/** Completes the parameter using a snippet, and closes it if needed */
function complete(template: string) {
  return (view: EditorView, option: Completion, from: number, to: number) => {
    const isClosed = view.state.sliceDoc(to, to + 1) === '}';
    // The final field places the cursor after the parameter
    snippet(`${template}}\${}`)(view, option, from, isClosed ? to + 1 : to);
  };
}

const TYPE_COMPLETIONS: Completion[] = [
  {
    label: 'name=value',
    detail: 'use a value more than once',
    apply: complete('${name}=${value}'),
  },
  {
    label: '@choice[a,b]',
    detail: 'choose from a list',
    apply: complete('@choice[${dev},${prod}]'),
  },
  { label: '@int', detail: 'random number', apply: complete('@int') },
  {
    label: '@int[min,max]',
    detail: 'random number in a range',
    apply: complete('@int[${1},${10}]'),
  },
  { label: '@string', detail: 'random text', apply: complete('@string') },
  {
    label: '@string[min,max]',
    detail: 'random text with a length',
    apply: complete('@string[${5},${10}]'),
  },
  { label: '@bool', detail: 'random true or false', apply: complete('@bool') },
  { label: '@uuid', detail: 'random UUID', apply: complete('@uuid') },
  { label: '@date', detail: 'current date', apply: complete('@date') },
  {
    label: '@date[format]',
    detail: 'current time in a format',
    apply: complete('@date[${YYYY-MM-DD HH:MM:SS}]'),
  },
  {
    label: '@timestamp',
    detail: 'current time with its time zone',
    apply: complete('@timestamp'),
  },
  { label: '@unix', detail: 'current Unix time', apply: complete('@unix') },
  { label: '@port', detail: 'port that is free', apply: complete('@port') },
  {
    label: '@port[min,max]',
    detail: 'port that is free in a range',
    apply: complete('@port[${3000},${3999}]'),
  },
  {
    label: '@words',
    detail: 'random name, like brave-otter',
    apply: complete('@words'),
  },
];

function completeParameters(context: CompletionContext) {
  const match = context.matchBefore(/\?\{@?[\w-]*/);
  if (!match) return null;

  const usages = context.state.field(usagesField);
  const nameCompletions = names(usages).map((name): Completion => {
    const usage = usages.find((u) => u.parameter?.name === name);
    return {
      label: name,
      detail: usage?.parameter ? describe(usage.parameter) : undefined,
      apply: complete(name),
      boost: 10,
    };
  });

  return {
    from: match.from + 2,
    options: [...nameCompletions, ...TYPE_COMPLETIONS],
    validFor: /^@?[\w-]*$/,
  };
}

export const parameterHighlighting: Extension = [
  usagesField,
  analyzer,
  highlighter,
  nameTooltip,
];

/** Highlights, checks and completes the parameters in the text */
export const parameters: Extension = [
  parameterHighlighting,
  autocompletion({ override: [completeParameters], icons: false }),
  // Dialogs hide anything outside of them
  tooltips({
    tooltipSpace: ({ dom }) =>
      (
        dom.closest('[role=dialog]') ?? document.documentElement
      ).getBoundingClientRect(),
  }),
];

/** Converts a position in a filled in command to the selection in the text it was made from */
export function selectionInTemplate(
  state: EditorState,
  filled: FilledCommand,
  position: number,
): { anchor: number; head: number } {
  // Both have the same parameters, in the same order
  const usages = state.field(usagesField);
  const next = filled.values.findIndex((value) => position <= value.to);
  if (next >= 0 && usages[next] && filled.values[next].from <= position) {
    return { anchor: usages[next].from, head: usages[next].to };
  }

  // Values do not contain line breaks, so the lines are the same
  const textBefore = filled.command.slice(0, position);
  const lineStart = textBefore.lastIndexOf('\n') + 1;
  const lineNumber = textBefore.split('\n').length;
  const line = state.doc.line(Math.min(lineNumber, state.doc.lines));

  const previous = (next >= 0 ? next : filled.values.length) - 1;
  const isOnLine = previous >= 0 && filled.values[previous].from >= lineStart;
  const offset =
    isOnLine && usages[previous]
      ? usages[previous].to + position - filled.values[previous].to
      : line.from + position - lineStart;

  // The text can also differ slightly because of escaped parameters
  const anchor = Math.max(line.from, Math.min(offset, line.to));
  return { anchor, head: anchor };
}
