import { cmdStackIconWithText } from './cmdStackIcon';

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
              <kbd className="rounded-sm border bg-muted px-1.5 py-0.5 font-sans text-xs">
                {keys}
              </kbd>
            </dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
