import { clearError, showError, showNotice } from '@/lib/notifications';
import { summarizeCommand } from '@/lib/utils';
import { atom, useAtom, useAtomValue, useSetAtom } from 'jotai';
import { atomWithRefresh } from 'jotai/utils';
import { invoke } from '@tauri-apps/api/core';
import { startTransition, useCallback } from 'react';

import { Command } from './types/command';
import { SettingsConfig } from './types/config';

type Config = {
  selected: Command['id'] | null;
};

const configAtom = atom<Config>({
  selected: null,
});

export function useCommand() {
  return useAtom(configAtom);
}

const hasUnsavedChangesAtom = atom(false);
const pendingSelectionAtom = atom<Command['id'] | null>(null);

export function useSetHasUnsavedChanges() {
  return useSetAtom(hasUnsavedChangesAtom);
}

/** The command to select once the user agrees to discard their changes */
export function usePendingSelection() {
  return useAtom(pendingSelectionAtom);
}

/** Selects a command, or asks the user first if they have unsaved changes */
const selectCommandAtom = atom(null, (get, set, id: Command['id']) => {
  if (get(configAtom).selected === id) return;
  if (get(hasUnsavedChangesAtom)) {
    set(pendingSelectionAtom, id);
  } else {
    set(configAtom, { selected: id });
  }
});

const selectNewCommandAtom = atom(null, (get, set, id: Command['id']) => {
  if (get(hasUnsavedChangesAtom)) {
    // Do not interrupt the user, since they did not ask to leave the open command
    showNotice('Command added');
  } else {
    set(configAtom, { selected: id });
  }
});

const DELETE_ERROR = 'The command could not be deleted';
const RESTORE_ERROR = 'The command could not be restored';

/** Deletes a command, and lets the user undo it for a few seconds */
const deleteCommandAtom = atom(null, async (get, set, id: Command['id']) => {
  let deleted: Command;
  try {
    deleted = await invoke<Command>('delete_command', { command: { id } });
  } catch (error) {
    showError(DELETE_ERROR, error);
    return;
  }
  clearError(DELETE_ERROR);
  startTransition(() => {
    set(allCommandsAtom);
    if (get(configAtom).selected === id) set(configAtom, { selected: null });
  });

  async function onUndo() {
    try {
      await invoke('restore_command', { command: deleted });
    } catch (error) {
      showError(RESTORE_ERROR, error);
      return;
    }
    startTransition(() => {
      set(allCommandsAtom);
      // Do not interrupt the user if they are editing another command by now
      if (!get(hasUnsavedChangesAtom)) set(configAtom, { selected: id });
    });
  }
  showNotice(
    'Command deleted',
    deleted.name || summarizeCommand(deleted.command).slice(0, 80),
    { label: 'Undo', onClick: onUndo },
  );
});

export function useDeleteCommand() {
  return useSetAtom(deleteCommandAtom);
}

export function useSelectNewCommand() {
  return useSetAtom(selectNewCommandAtom);
}

export function useSelectCommand() {
  return useSetAtom(selectCommandAtom);
}

const searchAtom = atom('');

export function useSearch() {
  return useAtom(searchAtom);
}

const allCommandsAtom = atomWithRefresh((_get) =>
  invoke<Command[]>('list_commands'),
);

const commandsAtom = atom(async (get) => {
  const search = get(searchAtom);
  // Also ensures that we search again when the commands are refreshed
  const allCommands = await get(allCommandsAtom);

  return search.trim()
    ? invoke<Command[]>('search_commands', { search })
    : allCommands;
});

// Refreshing suspends until the new data has loaded. This must be done in a transition so
// that the current data is displayed in the meantime, instead of React unmounting the app.
function useTransitionRefresh(refresh: () => void) {
  return useCallback(() => startTransition(refresh), [refresh]);
}

/** The commands matching the current search */
export function useCommands() {
  const commands = useAtomValue(commandsAtom);
  const refresh = useSetAtom(allCommandsAtom);
  return [commands, useTransitionRefresh(refresh)] as const;
}

/** All commands, regardless of the current search */
export function useAllCommands() {
  return useAtomValue(allCommandsAtom);
}

/** Every tag, including the ones that only contain other tags. ex. `git` for `git/branch` */
const tagsAtom = atom(async (get) => {
  const tags = new Set<string>();
  for (const { tag } of await get(allCommandsAtom)) {
    const parts = tag?.split('/') ?? [];
    parts.forEach((_, i) => tags.add(parts.slice(0, i + 1).join('/')));
  }
  tags.delete('');
  return [...tags].sort((a, b) => a.localeCompare(b));
});

export function useTags() {
  return useAtomValue(tagsAtom);
}

const settingsAtom = atomWithRefresh((_get) => {
  return invoke<SettingsConfig>('read_config').then((r) => r);
});

export function useSettings() {
  const [settings, refresh] = useAtom(settingsAtom);
  return [settings, useTransitionRefresh(refresh)] as const;
}
