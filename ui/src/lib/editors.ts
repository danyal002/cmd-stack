import { showError, showNotice } from '@/lib/notifications';
import {
  addPendingText,
  getPendingText,
  usePendingText,
} from '@/lib/unsaved-changes';
import { Command } from '@/types/command';
import { invoke } from '@tauri-apps/api/core';
import { useEffect } from 'react';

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

/** The last known text of each command that is open in another editor */
const openTexts = new Map<Command['id'], string>();
/** The last of these texts which was used for the draft of the command */
const usedTexts = new Map<Command['id'], string>();

/** Finds changes that were saved in another editor, also for commands which are not selected */
export async function checkEditors() {
  for (const id of openTexts.keys()) {
    const text = await invoke<string | null>('read_editor_changes', {
      commandId: id,
    });
    if (text === null || text === openTexts.get(id)) continue;
    openTexts.set(id, text);
    addPendingText(id, text);
  }
}

export function useWatchEditors() {
  useEffect(() => {
    const onCheck = () => {
      checkEditors().catch((error) => console.error(error));
    };
    const interval = setInterval(onCheck, CHECK_INTERVAL_MS);
    // Timers are slowed down while the window is in the background
    window.addEventListener('focus', onCheck);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onCheck);
    };
  }, []);
}

interface ExternalEditorOptions {
  command: Command;
  draft: string;
  /** Called with the text that was saved in the editor, and the one before that */
  onChange: (text: string, previousText: string | undefined) => void;
}

/** Allows a command to be edited in another app. Returns a function to open it */
export function useExternalEditor({
  command: { id, name },
  draft,
  onChange,
}: ExternalEditorOptions) {
  usePendingText(id, (text) => {
    const previousText = usedTexts.get(id);
    usedTexts.set(id, text);
    onChange(text, previousText);
  });

  return async function open(editor: string) {
    try {
      // Do not replace anything that was just saved in the editor
      await checkEditors();
      const text = await invoke<string>('open_in_editor', {
        commandId: id,
        text: getPendingText(id) ?? draft,
        name,
      });
      const isFirstTime = !openTexts.has(id);
      openTexts.set(id, text);
      usedTexts.set(id, text);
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
