import { cmdStackIconWithText } from './cmdStackIcon';
import { Kbd } from './ui/kbd';

const SHORTCUTS = [
  { keys: '⌘ N', description: 'Add a command' },
  { keys: '⌘ K', description: 'Search' },
  { keys: '⌘ S', description: 'Save your changes' },
];

/** Shown when no command is selected */
export function Welcome() {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-8 p-8">
      <div className="[&_svg]:h-12 [&_svg]:w-auto">{cmdStackIconWithText}</div>
      <p className="text-sm text-muted-foreground">
        Select a command to view or run it
      </p>
      <dl className="grid grid-cols-[auto_auto] items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
        {SHORTCUTS.map(({ keys, description }) => (
          <div key={keys} className="contents">
            <dt className="justify-self-end">
              <Kbd>{keys}</Kbd>
            </dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
