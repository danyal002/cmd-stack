import { python } from '@codemirror/lang-python';
import {
  HighlightStyle,
  indentUnit,
  StreamLanguage,
  syntaxHighlighting,
} from '@codemirror/language';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { Extension, Text } from '@codemirror/state';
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

const shellLanguage = StreamLanguage.define(shell);

export function isPython(doc: Text): boolean {
  return /^#!.*python/.test(doc.line(1).text);
}

export function language(doc: Text): Extension {
  return isPython(doc) ? [python(), indentUnit.of('    ')] : shellLanguage;
}
