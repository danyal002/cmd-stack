import { invoke } from '@tauri-apps/api/core';
import { isScript } from './utils';

export function formatScript(script: string): Promise<string> {
  return invoke<string>('format_script', { script });
}

/** Formats a script before saving it. If this fails, the script is kept as it is. */
export async function formatBeforeSave(
  command: string,
): Promise<{ command: string; problem?: string }> {
  if (!isScript(command)) return { command };

  return formatScript(command)
    .then((formatted) => ({ command: formatted }))
    .catch((error) => ({ command, problem: String(error) }));
}
