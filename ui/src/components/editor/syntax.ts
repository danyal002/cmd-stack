import { python } from '@codemirror/lang-python';
import {
  HighlightStyle,
  indentUnit,
  ensureSyntaxTree,
  forceParsing,
  StreamLanguage,
  syntaxHighlighting,
  syntaxTree,
  syntaxTreeAvailable,
} from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { Extension, Text } from '@codemirror/state';
import { EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { tags } from '@lezer/highlight';

export const syntaxColours = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.comment, class: 'cm-syntax-comment' },
    {
      tag: [tags.string, tags.special(tags.string)],
      class: 'cm-syntax-string',
    },
    { tag: [tags.keyword, tags.operatorKeyword], class: 'cm-syntax-keyword' },
    { tag: [tags.number, tags.bool, tags.null], class: 'cm-syntax-number' },
    {
      tag: [tags.standard(tags.name), tags.function(tags.variableName)],
      class: 'cm-syntax-function',
    },
  ]),
);

/** The most time to delay a frame for, so that what is visible is never shown without colours */
const VISIBLE_PARSE_MS = 50;
/** Short enough to not affect typing or scrolling */
const BACKGROUND_PARSE_MS = 10;

/**
 * Parses scripts without waiting.
 *
 * CodeMirror parses long documents using `requestIdleCallback`. WebKit does not have it, in which
 * case CodeMirror waits for half a second before each step, which is noticeable when scrolling.
 */
const eagerParsing = ViewPlugin.fromClass(
  class {
    private timeout: ReturnType<typeof setTimeout> | null = null;
    private isDestroyed = false;

    constructor(private view: EditorView) {
      this.parseVisible();
      this.scheduleRest();
    }

    update({ docChanged, viewportChanged }: ViewUpdate) {
      if (viewportChanged || docChanged) this.parseVisible();
      this.scheduleRest();
    }

    destroy() {
      this.isDestroyed = true;
      if (this.timeout !== null) clearTimeout(this.timeout);
    }

    private isParsed(upTo: number): boolean {
      const { state } = this.view;
      return (
        syntaxTreeAvailable(state, upTo) && syntaxTree(state).length >= upTo
      );
    }

    private parseVisible() {
      if (this.isParsed(this.view.viewport.to)) return;
      // The view cannot be updated during an update, but this still runs before the next frame
      queueMicrotask(() => {
        if (this.isDestroyed) return;
        forceParsing(this.view, this.view.viewport.to, VISIBLE_PARSE_MS);
      });
    }

    private scheduleRest() {
      const { state } = this.view;
      if (this.timeout !== null || this.isParsed(state.doc.length)) return;

      this.timeout = setTimeout(() => {
        this.timeout = null;
        const { state } = this.view;
        if (ensureSyntaxTree(state, state.doc.length, BACKGROUND_PARSE_MS)) {
          // Uses the new tree
          this.view.dispatch({});
        } else {
          this.scheduleRest();
        }
      });
    }
  },
);

const shellLanguage = StreamLanguage.define(shell);

export function isPython(doc: Text): boolean {
  return /^#!.*python/.test(doc.line(1).text);
}

export function language(doc: Text): Extension {
  return [
    isPython(doc) ? [python(), indentUnit.of('    ')] : shellLanguage,
    eagerParsing,
  ];
}
