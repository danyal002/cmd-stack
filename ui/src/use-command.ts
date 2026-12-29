import { atom, useAtom } from 'jotai';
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

const commandsAtom = atomWithRefresh((get) => {
  const search = get(searchAtom);
  return invoke<Command[]>('search_commands', { search: search }).then(
    (r) => r,
  );
});

// Refreshing suspends until the new data has loaded. This must be done in a transition so
// that the current data is displayed in the meantime, instead of React unmounting the app.
function useTransitionRefresh(refresh: () => void) {
  return useCallback(() => startTransition(refresh), [refresh]);
}

export function useCommands() {
  const [commands, refresh] = useAtom(commandsAtom);
  return [commands, useTransitionRefresh(refresh)] as const;
}

const settingsAtom = atomWithRefresh((_get) => {
  return invoke<SettingsConfig>('read_config').then(
    (r) => r,
  );
});

export function useSettings() {
  const [settings, refresh] = useAtom(settingsAtom);
  return [settings, useTransitionRefresh(refresh)] as const;
}
