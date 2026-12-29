import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { chooseOtherEditor, EditorApp } from '@/lib/editors';
import { clearError, showError, SETTINGS_ERROR } from '@/lib/notifications';
import { cn } from '@/lib/utils';
import { DefaultTerminal, TERMINAL_NAMES } from '@/types/config';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';

const TERMINAL_QUESTION = 'Which terminal do you use?';
const EDITOR_QUESTION = 'What’s your favourite editor?';

/** Asks for anything that was not chosen yet, usually when the app is started for the first time */
export function SetupDialog() {
  const [settings, refreshSettings] = useSettings();
  const [terminals, setTerminals] = useState<DefaultTerminal[]>([]);
  const [terminal, setTerminal] = useState<DefaultTerminal>();
  const [editors, setEditors] = useState<EditorApp[]>([]);
  const [editor, setEditor] = useState<string>();

  const needsTerminal = settings.default_terminal === undefined;
  const needsEditor = settings.default_editor === undefined;

  useEffect(() => {
    if (!needsTerminal) return;
    invoke<DefaultTerminal[]>('installed_terminals')
      .then((installed) => {
        setTerminals(installed);
        setTerminal(installed[0]);
      })
      .catch((error) => console.error(error));
  }, [needsTerminal]);

  useEffect(() => {
    if (!needsEditor) return;
    invoke<EditorApp[]>('list_editors')
      .then((installed) => {
        setEditors(installed);
        const suggested = installed.find((e) => e.is_git_editor);
        setEditor((suggested ?? installed[0])?.path);
      })
      .catch((error) => console.error(error));
  }, [needsEditor]);

  // There is nothing to choose if there is only one terminal
  const showTerminals = needsTerminal && terminals.length > 1;
  const showEditors = needsEditor && editors.length > 0;
  const onlyQuestion = showTerminals ? TERMINAL_QUESTION : EDITOR_QUESTION;
  const title = showTerminals && showEditors ? 'Set up CmdStack' : onlyQuestion;

  async function onOtherEditor() {
    const other = await chooseOtherEditor();
    if (!other) return;
    if (!editors.some(({ path }) => path === other.path)) {
      setEditors([...editors, other]);
    }
    setEditor(other.path);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    invoke('write_config', {
      config: {
        ...settings,
        ...(showTerminals && { default_terminal: terminal }),
        ...(showEditors && { default_editor: editor }),
      },
    })
      .then(() => {
        clearError(SETTINGS_ERROR);
        refreshSettings();
      })
      .catch((error) => showError(SETTINGS_ERROR, error));
  }

  return (
    <Dialog open={showTerminals || showEditors}>
      <DialogContent
        hideClose
        className="max-h-screen max-w-sm overflow-y-auto"
      >
        <form onSubmit={onSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              You can change this later in Settings.
            </DialogDescription>
          </DialogHeader>
          {showTerminals && (
            <Choices
              question={TERMINAL_QUESTION}
              isTitle={!showEditors}
              name="terminal"
              options={terminals.map((terminal) => ({
                value: terminal,
                label: TERMINAL_NAMES[terminal],
              }))}
              value={terminal}
              onChange={(value) => setTerminal(value as DefaultTerminal)}
            />
          )}
          {showEditors && (
            <Choices
              question={EDITOR_QUESTION}
              isTitle={!showTerminals}
              name="editor"
              options={editors.map(({ name, path, is_git_editor }) => ({
                value: path,
                label: name,
                hint: is_git_editor ? 'Used by git' : undefined,
              }))}
              value={editor}
              onChange={setEditor}
            >
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onOtherEditor}
                className="text-muted-foreground"
              >
                Other app…
              </Button>
            </Choices>
          )}
          <DialogFooter>
            <Button type="submit">Continue</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ChoicesProps {
  question: string;
  /** Whether the question is already the title of the dialog */
  isTitle: boolean;
  name: string;
  options: { value: string; label: string; hint?: string }[];
  value: string | undefined;
  onChange: (value: string) => void;
  children?: React.ReactNode;
}

function Choices({
  question,
  isTitle,
  name,
  options,
  value,
  onChange,
  children,
}: ChoicesProps) {
  return (
    <fieldset className="space-y-2">
      <legend className={isTitle ? 'sr-only' : 'mb-2 text-sm font-medium'}>
        {question}
      </legend>
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            'flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-sm font-medium hover:bg-accent has-focus-visible:ring-1 has-focus-visible:ring-ring',
            option.value === value && 'border-primary bg-accent',
          )}
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            className="accent-primary outline-hidden"
          />
          {option.label}
          {option.hint && (
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              {option.hint}
            </span>
          )}
        </label>
      ))}
      {children}
    </fieldset>
  );
}
