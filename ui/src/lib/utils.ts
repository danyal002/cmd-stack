import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Scripts are shown as their first line and the number of lines after it */
export function summarizeCommand(command: string): string {
  const lines = command.trim().split('\n');
  const firstLine =
    lines.find((line) => line.trim() && !line.startsWith('#!')) ?? lines[0];
  if (lines.length === 1) return firstLine;

  return `${firstLine} (+${lines.length - 1} ${lines.length === 2 ? 'line' : 'lines'})`;
}
