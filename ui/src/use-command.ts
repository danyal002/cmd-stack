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

const settingsAtom = atomWithRefresh((_get) => {
  return invoke<SettingsConfig>('read_config').then((r) => r);
});

export function useSettings() {
  const [settings, refresh] = useAtom(settingsAtom);
  return [settings, useTransitionRefresh(refresh)] as const;
}
