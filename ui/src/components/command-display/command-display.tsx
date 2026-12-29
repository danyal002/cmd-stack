import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/hooks/use-toast';
import { formatBeforeSave } from '@/lib/format';
import { Command } from '@/types/command';
import { FilledCommand, isUserProvided } from '@/types/parameter';
import {
  useCommand,
  useCommands,
  usePendingSelection,
  useSetHasUnsavedChanges,
  useSettings,
} from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { RefreshCwIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DiscardDialog } from '../discard-dialog';
import { ScriptEditorHandle } from '../editor/script-editor';
import { ScrollArea } from '../ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { CommandBox, CommandTab } from './command-box';
import { CommandDetails } from './command-details';
import { parameterInputId, ParamViewer } from './param-viewer';
import { useFilledCommand } from './use-filled-command';

export function CommandDisplay({ command }: { command: Command | null }) {
  if (!command) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        No command selected
      </div>
    );
  }
  return <SelectedCommand command={command} />;
}

function SelectedCommand({ command }: { command: Command }) {
  const [, refreshCommands] = useCommands();
  const [settings] = useSettings();
  const [, selectCommand] = useCommand();
  const [pendingSelection, setPendingSelection] = usePendingSelection();
  const setHasUnsavedChanges = useSetHasUnsavedChanges();

  const [tab, setTab] = useState<CommandTab>('filled');
  const editorRef = useRef<ScriptEditorHandle>(null);

  /** What the user sees, including changes which are still being saved */
  const [saved, setSaved] = useState(command);
  const saves = useRef({
    /** The latest version which was saved successfully */
    confirmed: command,
    pendingCount: 0,
    queue: Promise.resolve(true),
  }).current;
  const [draft, setDraft] = useState(command.command);
  const hasUnsavedChanges = draft !== saved.command;
  const latestDraft = useRef(draft);
  latestDraft.current = draft;

  const { parameters, problem, values, filled, setValue, regenerate } =
    useFilledCommand(draft);
  const [activeParameter, setActiveParameter] = useState<number | null>(null);
  /** A single command which was changed before running it */
  const [tweaked, setTweaked] = useState<FilledCommand | null>(null);
  useEffect(() => setTweaked(null), [filled]);

  // The command can also be changed elsewhere, ex. using the CLI
  useEffect(() => {
    if (saves.pendingCount > 0) return; // This does not include the changes yet
    if (!hasUnsavedChanges) setDraft(command.command);
    saves.confirmed = command;
    setSaved(command);
  }, [command]);

  useEffect(() => {
    setHasUnsavedChanges(hasUnsavedChanges);
    return () => setHasUnsavedChanges(false);
  }, [hasUnsavedChanges]);

  /**
   * Only changes the provided properties, and keeps the draft of the command separate.
   * Returns whether it succeeded.
   */
  function save(changes: Partial<Command>, problem?: string): Promise<boolean> {
    setSaved((current) => ({ ...current, ...changes }));

    // Each save includes every property, so it has to know whether the previous one succeeded
    saves.pendingCount++;
    const result = saves.queue.then(async () => {
      let isSaved = false;
      const newCommand = { ...saves.confirmed, ...changes };
      const { id, name, command, tag, note, favourite } = newCommand;
      try {
        await invoke('update_command', {
          commandId: id,
          command: { name, command, tag, note, favourite },
        });
        saves.confirmed = newCommand;
        isSaved = true;
        toast({
          title: 'Command updated ✅ ',
          description: problem && `Not formatted: ${problem}`,
        });
      } catch (error) {
        console.error(error);
        toast({ title: `${error} ❌` });

        // Only undo these changes, since there may have been others in the meantime
        const { confirmed } = saves;
        const undo = Object.fromEntries(
          Object.keys(changes).map((key) => [
            key,
            confirmed[key as keyof Command],
          ]),
        );
        setSaved((current) => ({ ...current, ...undo }));
      }
      saves.pendingCount--;
      refreshCommands();
      return isSaved;
    });
    saves.queue = result;
    return result;
  }

  async function onSaveDraft({ keepEditing = false } = {}) {
    if (!hasUnsavedChanges || !draft.trim()) return;

    const { command: text, problem } = settings.format_on_save
      ? await formatBeforeSave(draft)
      : { command: draft };
    // Keep anything that was typed while formatting
    setDraft((current) => (current === draft ? text : current));
    const isSaved = await save({ command: text }, problem);
    // Do not interrupt the user if they are still typing
    if (isSaved && !keepEditing && latestDraft.current === text) {
      setTab('filled');
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key !== 's' && e.key !== 'Enter') return;

    e.preventDefault();
    e.stopPropagation();
    // Cmd+S is often used while still editing
    onSaveDraft({ keepEditing: e.key === 's' });
  }

  function onDiscard() {
    selectCommand({ selected: pendingSelection });
    setPendingSelection(null);
  }

  function onClickParameter(parameter: number) {
    setActiveParameter(parameter);
    document.getElementById(parameterInputId(parameter))?.focus();
  }

  return (
    <>
      <DiscardDialog
        open={pendingSelection !== null}
        onCancel={() => setPendingSelection(null)}
        onDiscard={onDiscard}
      />
      <div onKeyDownCapture={onKeyDown} className="flex h-screen flex-col">
        <CommandDetails
          command={saved}
          onSave={save}
          onEditCommand={() => {
            setTab('edit');
            editorRef.current?.focus();
          }}
        />
        <Separator />
        <ScrollArea className="flex-1">
          <div className="space-y-4 p-4">
            <CommandBox
              command={saved}
              tab={tab}
              onChangeTab={setTab}
              draft={draft}
              onChangeDraft={setDraft}
              hasUnsavedChanges={hasUnsavedChanges}
              onSave={() => onSaveDraft()}
              onCancel={() => {
                setDraft(saved.command);
                setTab('filled');
              }}
              editorRef={editorRef}
              filled={tweaked ?? filled ?? { command: draft, values: [] }}
              onChangeFilled={(text) =>
                setTweaked({ command: text, values: [] })
              }
              problem={problem}
              parameters={parameters}
              activeParameter={activeParameter}
              onClickParameter={onClickParameter}
            />
            {parameters.length > 0 && (
              <div>
                <div className="mb-1 flex h-9 items-center">
                  <h3 className="text-sm font-medium">Parameters</h3>
                  {/* Only allow regenerating parameters if any are randomly generated */}
                  {parameters.some((p) => !isUserProvided(p)) && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          type="button"
                          onClick={regenerate}
                        >
                          <RefreshCwIcon size={12} />
                          <span className="sr-only">Regenerate Parameters</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Regenerate Parameters</TooltipContent>
                    </Tooltip>
                  )}
                </div>
                <ParamViewer
                  parameters={parameters}
                  values={values}
                  onChangeValue={setValue}
                  onFocusParameter={setActiveParameter}
                />
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </>
  );
}
