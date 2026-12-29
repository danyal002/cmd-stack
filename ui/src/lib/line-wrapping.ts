import { Compartment } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { useAtom, useAtomValue } from 'jotai';
import { atomWithStorage } from 'jotai/utils';
import { RefObject, useEffect, useRef } from 'react';

/** Shared by every editor, and remembered after closing the app */
const wrapLinesAtom = atomWithStorage('wrap-lines', true, undefined, {
  getOnInit: true,
});

export function useWrapLines() {
  return useAtom(wrapLinesAtom);
}

/** Returns the extension to create the editor with, and updates it when the setting changes */
export function useLineWrapping(viewRef: RefObject<EditorView | null>) {
  const wrapLines = useAtomValue(wrapLinesAtom);
  const compartment = useRef(new Compartment()).current;
  const extension = wrapLines ? EditorView.lineWrapping : [];

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartment.reconfigure(extension) });
  }, [wrapLines]);

  return compartment.of(extension);
}
