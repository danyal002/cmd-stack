import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { DefaultTerminal, TERMINAL_NAMES } from '@/types/config';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';

/** Asks which terminal to use when the app is started for the first time */
export function ChooseTerminalDialog() {
  const [settings, refreshSettings] = useSettings();
  const [terminals, setTerminals] = useState<DefaultTerminal[]>([]);
  const [selected, setSelected] = useState<DefaultTerminal>();
  const isChosen = settings.default_terminal !== undefined;

  useEffect(() => {
    if (isChosen) return;

    invoke<DefaultTerminal[]>('installed_terminals')
      .then((installed) => {
        setTerminals(installed);
        setSelected(installed[0]);
      })
      .catch((error) => console.error(error));
  }, [isChosen]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    invoke('write_config', {
      config: { ...settings, default_terminal: selected },
    })
      .then(refreshSettings)
      .catch((error) => {
        console.error(error);
        toast({ title: `${error} ❌` });
      });
  }

  return (
    // There is nothing to choose if there is only one terminal
    <Dialog open={!isChosen && terminals.length > 1}>
      <DialogContent hideClose className="max-w-sm">
        <form onSubmit={onSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Which terminal do you use?</DialogTitle>
            <DialogDescription>
              CmdStack runs your commands in this terminal. You can change it
              later in Settings.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            {terminals.map((terminal) => (
              <label
                key={terminal}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-md border p-3 text-sm font-medium hover:bg-accent has-focus-visible:ring-1 has-focus-visible:ring-ring',
                  terminal === selected && 'border-primary bg-accent',
                )}
              >
                <input
                  type="radio"
                  name="terminal"
                  value={terminal}
                  checked={terminal === selected}
                  onChange={() => setSelected(terminal)}
                  className="accent-primary outline-hidden"
                />
                {TERMINAL_NAMES[terminal]}
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button type="submit">Continue</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
