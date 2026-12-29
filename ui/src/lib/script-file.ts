import { useEffect, useRef, useState } from 'react';

const MAX_SIZE = 1024 * 1024;

export interface ScriptFile {
  /** Without the extension */
  name: string;
  text: string;
}

export async function readScriptFile(file: File): Promise<ScriptFile> {
  if (file.size > MAX_SIZE) throw 'It is larger than 1 MB';

  let text;
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    text = decoder.decode(await file.arrayBuffer());
  } catch {
    // Also the case for folders, which cannot be read
    throw 'It is not a text file';
  }
  if (text.includes('\0')) throw 'It is not a text file';
  if (!text.trim()) throw 'It is empty';

  return {
    name: file.name.replace(/(?<=.)\.[^.]*$/, ''),
    text: text.replace(/\r\n?/g, '\n').trimEnd(),
  };
}

/** Whether the file can be dropped into the text at its position, which the editor does itself */
function isEditor(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('.cm-content[contenteditable=true]') !== null
  );
}

/**
 * Handles files which are dropped anywhere in the window. Returns whether a file is being dragged.
 *
 * Files dropped into an editor are only handled if `shouldReplaceEditor` returns true.
 */
export function useFileDrop(
  onDrop: (files: File[]) => void,
  shouldReplaceEditor: () => boolean,
): boolean {
  const [isDragging, setIsDragging] = useState(false);
  const callbacksRef = useRef({ onDrop, shouldReplaceEditor });
  callbacksRef.current = { onDrop, shouldReplaceEditor };

  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const hasFiles = (e: DragEvent) =>
      e.dataTransfer?.types.includes('Files') ?? false;

    function onDragOver(e: DragEvent) {
      if (!hasFiles(e)) return;
      // Otherwise, the window opens the file instead of the app
      e.preventDefault();
      setIsDragging(true);
      // This event repeats while dragging, and there is no reliable event for leaving the window
      clearTimeout(timeout);
      timeout = setTimeout(() => setIsDragging(false), 500);
    }

    function onDropFiles(e: DragEvent) {
      if (!hasFiles(e)) return;
      clearTimeout(timeout);
      setIsDragging(false);

      const { onDrop, shouldReplaceEditor } = callbacksRef.current;
      if (isEditor(e.target) && !shouldReplaceEditor()) return;
      e.preventDefault();
      e.stopPropagation();
      onDrop([...(e.dataTransfer?.files ?? [])]);
    }

    window.addEventListener('dragover', onDragOver, true);
    window.addEventListener('drop', onDropFiles, true);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener('dragover', onDragOver, true);
      window.removeEventListener('drop', onDropFiles, true);
    };
  }, []);

  return isDragging;
}
