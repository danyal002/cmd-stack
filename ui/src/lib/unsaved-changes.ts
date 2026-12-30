import { Command } from '@/types/command';
import { useAllCommands } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { atom, getDefaultStore, useAtomValue, useSetAtom } from 'jotai';
import { useEffect, useMemo } from 'react';

type Id = Command['id'];

interface Draft {
  id: Id;
  text: string;
}

/** The changes to the selected command, or null if there are none */
const draftAtom = atom<Draft | null>(null);

/**
 * Text that was saved in another editor, or recovered after quitting, by the ID of the command.
 * It becomes a draft once the command is selected.
 */
const pendingTextsAtom = atom<ReadonlyMap<Id, string>>(new Map());
const store = getDefaultStore();

export const hasDraftAtom = atom((get) => get(draftAtom) !== null);

export function useSetDraft() {
  return useSetAtom(draftAtom);
}

export function getPendingText(id: Id): string | undefined {
  return store.get(pendingTextsAtom).get(id);
}

export function addPendingText(id: Id, text: string) {
  store.set(pendingTextsAtom, (texts) => new Map(texts).set(id, text));
}

/** Calls the function when there is new text for the selected command */
export function usePendingText(id: Id, onText: (text: string) => void) {
  const text = useAtomValue(pendingTextsAtom).get(id);
  useEffect(() => {
    if (text === undefined) return;
    store.set(pendingTextsAtom, (texts) => {
      const others = new Map(texts);
      others.delete(id);
      return others;
    });
    onText(text);
  }, [text]);
}

/** Every command with changes that are not saved, and their text */
export function useUnsavedChanges(): ReadonlyMap<Id, string> {
  const commands = useAllCommands();
  const pendingTexts = useAtomValue(pendingTextsAtom);
  const draft = useAtomValue(draftAtom);

  return useMemo(() => {
    const changes = new Map(pendingTexts);
    if (draft) changes.set(draft.id, draft.text);

    for (const [id, text] of changes) {
      const command = commands.find((c) => c.id === id);
      // It may have been deleted, or the same text may have been saved in the meantime
      if (!command || command.command === text) changes.delete(id);
    }
    return changes;
  }, [commands, pendingTexts, draft]);
}

/** Lets the backend know about unsaved changes, so that quitting does not lose them */
export function useReportUnsavedChanges(changes: ReadonlyMap<Id, string>) {
  useEffect(() => {
    invoke<Record<string, string>>('recover_unsaved_changes')
      .then((recovered) => {
        for (const [id, text] of Object.entries(recovered)) {
          // The type of an ID is a string, but it is a number in the database
          addPendingText(Number(id) as unknown as Id, text);
        }
      })
      .catch((error) => console.error(error));
  }, []);

  useEffect(() => {
    // Not for each key while typing
    const timeout = setTimeout(() => {
      invoke('set_unsaved_changes', {
        changes: Object.fromEntries(changes),
      }).catch((error) => console.error(error));
    }, 200);
    return () => clearTimeout(timeout);
  }, [changes]);
}
