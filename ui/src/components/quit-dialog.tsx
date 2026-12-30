import { checkEditors, useWatchEditors } from '@/lib/editors';
import {
  useReportUnsavedChanges,
  useUnsavedChanges,
} from '@/lib/unsaved-changes';
import { summarizeCommand } from '@/lib/utils';
import { useAllCommands } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';
import { DiscardDialog } from './discard-dialog';

function quit() {
  invoke('quit').catch((error) => console.error(error));
}

/** Asks before quitting if there are unsaved changes, and keeps track of these changes */
export function QuitDialog() {
  const commands = useAllCommands();
  const changes = useUnsavedChanges();
  const [isOpen, setIsOpen] = useState(false);
  useWatchEditors();
  useReportUnsavedChanges(changes);

  useEffect(() => {
    // The backend only sends this if there are unsaved changes
    const unlisten = listen('quit-requested', () => {
      checkEditors()
        .catch((error) => console.error(error))
        .finally(() => setIsOpen(true));
    });
    return () => {
      unlisten.then((unlisten) => unlisten());
    };
  }, []);

  const names = commands
    .filter(({ id }) => changes.has(id))
    .map(({ name, command }) => name || summarizeCommand(command));

  useEffect(() => {
    // ex. the text in the editor is the same as the saved command
    if (isOpen && names.length === 0) quit();
  }, [isOpen, names.length]);

  return (
    <DiscardDialog
      open={isOpen && names.length > 0}
      title="Quit without saving?"
      description={`These commands have changes which have not been saved: ${names.join(', ')}`}
      discardLabel="Quit"
      onCancel={() => setIsOpen(false)}
      onDiscard={quit}
    />
  );
}
