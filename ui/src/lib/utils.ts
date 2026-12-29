import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Scripts are shown as their first line and the number of lines after it */
export function summarizeCommand(command: string): string {
  const lines = command.trim().split('\n');
  const firstLine =
    lines.find((line) => line.trim() && !line.startsWith('#!')) ?? lines[0];
  if (lines.length === 1) return firstLine;

  return `${firstLine} (+${lines.length - 1} ${lines.length === 2 ? 'line' : 'lines'})`;
}

/** Scripts are commands with more than one line */
export function isScript(command: string): boolean {
  return command.trim().includes('\n');
}

/** Whether the script can be run by a shell, rather than another program such as Python */
export function isShellScript(script: string): boolean {
  const [firstLine] = script.trim().split('\n');
  return !firstLine.startsWith('#!') || /\b(ba|z|k|da)?sh\b/.test(firstLine);
}
