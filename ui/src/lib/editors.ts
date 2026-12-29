import { showError, showNotice } from '@/lib/notifications';
import { Command } from '@/types/command';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useRef } from 'react';

const CHECK_INTERVAL_MS = 1000;
const OPEN_ERROR = 'The editor could not be opened';
const CHOOSE_ERROR = 'The app could not be chosen';

export interface EditorApp {
  name: string;
  path: string;
  is_git_editor: boolean;
}

/** ex. "Zed" for `/Applications/Zed.app` */
export function editorName(path: string): string {
  return path.replace(/^.*\//, '').replace(/\.app$/, '');
}

/** Lets the user choose any app. Returns null if they cancel */
export async function chooseOtherEditor(): Promise<EditorApp | null> {
  try {
    return await invoke<EditorApp | null>('choose_other_editor');
  } catch (error) {
    showError(CHOOSE_ERROR, error);
    return null;
  }
}

/**
 * The last known text of each command that is open in another editor. This is kept when another
 * command is selected, so that changes made in the meantime are found after returning.
 */
const openTexts = new Map<Command['id'], string>();

interface ExternalEditorOptions {
  command: Command;
  draft: string;
  /** Called with the text that was saved in the editor, and the one before that */
  onChange: (text: string, previousText: string) => void;
}

/** Allows a command to be edited in another app. Returns a function to open it */
export function useExternalEditor(options: ExternalEditorOptions) {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const { id } = options.command;

  /** Returns the new text if it changed */
  async function check(): Promise<string | null> {
    if (!openTexts.has(id)) return null;
    const text = await invoke<string | null>('read_editor_changes', {
      commandId: id,
    });
    const previousText = openTexts.get(id)!;
    if (text === null || text === previousText) return null;

    openTexts.set(id, text);
    optionsRef.current.onChange(text, previousText);
    return text;
  }

  useEffect(() => {
    let isCurrent = true;
    const onCheck = () => {
      if (isCurrent) check().catch((error) => console.error(error));
    };
    onCheck();
    const interval = setInterval(onCheck, CHECK_INTERVAL_MS);
    // Timers are slowed down while the window is in the background
    window.addEventListener('focus', onCheck);
    return () => {
      isCurrent = false;
      clearInterval(interval);
      window.removeEventListener('focus', onCheck);
    };
  }, [id]);

  return async function open(editor: string) {
    try {
      // Do not replace anything that was just saved in the editor
      const newText = await check();
      const { command, draft } = optionsRef.current;
      const text = await invoke<string>('open_in_editor', {
        commandId: id,
        text: newText ?? draft,
        name: command.name,
      });
      const isFirstTime = !openTexts.has(id);
      openTexts.set(id, text);
      if (isFirstTime) {
        showNotice(
          `Opened in ${editorName(editor)}`,
          'Your changes appear here each time you save the file.',
        );
      }
    } catch (error) {
      showError(OPEN_ERROR, error);
    }
  };
}
