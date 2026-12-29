import { Command } from '@/types/command';

/** Where the user is in the sidebar */
export type Place =
  { type: 'all' } | { type: 'untagged' } | { type: 'tag'; tag: string };

/** Whether the command has the tag, or a tag inside of it */
export function hasTag(command: Command, tag: string): boolean {
  // `github` is not inside of `git`
  return command.tag === tag || !!command.tag?.startsWith(`${tag}/`);
}

export function isInPlace(command: Command, place: Place): boolean {
  switch (place.type) {
    case 'all':
      return true;
    case 'untagged':
      return !command.tag;
    case 'tag':
      return hasTag(command, place.tag);
  }
}
