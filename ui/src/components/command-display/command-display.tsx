import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { clearError, showError, showNotice } from '@/lib/notifications';
import { editorName, useExternalEditor } from '@/lib/editors';
import { formatBeforeSave } from '@/lib/format';
import { useShortcut } from '@/lib/shortcuts';
import { cn, isScript, summarizeCommand } from '@/lib/utils';
import { Command } from '@/types/command';
import { FilledCommand, isUserProvided } from '@/types/parameter';
import {
  useCommand,
  useCommands,
  useDeleteCommand,
  usePendingSelection,
  useSelectNewCommand,
  useSettings,
} from '@/use-command';
import { useSetDraft } from '@/lib/unsaved-changes';
import { invoke } from '@tauri-apps/api/core';
import { RefreshCwIcon } from 'lucide-react';
import { startTransition, useEffect, useRef, useState } from 'react';
import { DiscardDialog } from '../discard-dialog';
import { Welcome } from '../welcome';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { CommandBox, CommandTab } from './command-box';
import { CommandDetails } from './command-details';
import { CommandMenu } from './command-menu';
import { parameterInputId, ParamViewer } from './param-viewer';
import { useFilledCommand } from './use-filled-command';

const SAVE_ERROR = 'Your changes could not be saved';
const FILE_ERROR = 'The script could not be saved to a file';
const DUPLICATE_ERROR = 'The command could not be duplicated';

export function CommandDisplay({ command }: { command: Command | null }) {
  if (!command) return <Welcome />;
  return <SelectedCommand command={command} />;
}

function SelectedCommand({ command }: { command: Command }) {
  const [, refreshCommands] = useCommands();
  const [settings] = useSettings();
  const [, selectCommand] = useCommand();
  const [pendingSelection, setPendingSelection] = usePendingSelection();
  const reportDraft = useSetDraft();
  const selectNewCommand = useSelectNewCommand();
  const deleteCommand = useDeleteCommand();
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  const [tab, setTab] = useState<CommandTab>('filled');
  const [isExpanded, setIsExpanded] = useState(false);
  // Shows the search box
  useShortcut('k', () => setIsExpanded(false));
  useEffect(() => {
    if (!isExpanded) return;
    function onKeyDown(e: KeyboardEvent) {
      // Escape closes anything that is open first, such as suggestions or a menu
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('[role=dialog], [role=menu]')) return;
      setIsExpanded(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded]);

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

  /** A single command which was changed before running it */
  const [tweaked, setTweaked] = useState<FilledCommand | null>(null);
  const {
    parameters,
    problem,
    values,
    filled,
    isFilledCurrent,
    setValue,
    regenerate,
    replaceUsedPorts,
  } = useFilledCommand(draft, tweaked !== null);
  const [activeParameter, setActiveParameter] = useState<number | null>(null);
  useEffect(() => setTweaked(null), [filled]);

  // The command can also be changed elsewhere, ex. using the CLI
  useEffect(() => {
    if (saves.pendingCount > 0) return; // This does not include the changes yet
    if (!hasUnsavedChanges) setDraft(command.command);
    saves.confirmed = command;
    setSaved(command);
  }, [command]);

  useEffect(() => {
    reportDraft(hasUnsavedChanges ? { id: command.id, text: draft } : null);
  }, [hasUnsavedChanges, draft]);
  useEffect(() => () => reportDraft(null), []);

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
        clearError(SAVE_ERROR);
        if (problem) showNotice('Saved without formatting', problem);
      } catch (error) {
        showError(SAVE_ERROR, error);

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

  const editor = settings.default_editor ?? 'your editor';
  const openInEditor = useExternalEditor({
    command: saved,
    draft,
    onChange(text, previousText) {
      if (text === draft) return;
      setDraft(text);
      // The user may have also made changes here since then
      if (draft !== previousText && hasUnsavedChanges) {
        showNotice(
          'Your changes here were replaced',
          `You saved the file in ${editorName(editor)}.`,
          { label: 'Undo', onClick: () => setDraft(draft) },
        );
      }
    },
  });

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

  /** Returns the command to run if it is not the one which is shown */
  async function onBeforeRun(): Promise<string | null> {
    // Another app may have started to use a port, such as this command when it was run before
    const command = await replaceUsedPorts().catch((error) => {
      console.error(error);
      return null;
    });
    if (command !== null) {
      showNotice('Used another port', 'The one shown before is not free.');
    }
    return command;
  }

  async function onSaveToFile() {
    if (!filled || !isFilledCurrent) return;
    try {
      const path = await invoke<string | null>('save_script', {
        script: filled.command,
        name: saved.name,
      });
      clearError(FILE_ERROR);
      if (path) showNotice('Script saved', path);
    } catch (error) {
      showError(FILE_ERROR, error);
    }
  }

  async function onDuplicate() {
    // Include any changes which are still being saved
    await saves.queue;
    const { name, command, tag, note } = saves.confirmed;
    try {
      const id = await invoke<Command['id']>('add_command', {
        command: {
          name: name && `${name} copy`,
          command,
          tag,
          note,
          favourite: false,
        },
      });
      clearError(DUPLICATE_ERROR);
      startTransition(() => {
        refreshCommands();
        selectNewCommand(id);
      });
    } catch (error) {
      showError(DUPLICATE_ERROR, error);
    }
  }

  async function onDelete() {
    setIsConfirmingDelete(false);
    await saves.queue;
    deleteCommand(command.id);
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
      {/* Deleting can be undone, but that does not include changes which were not saved */}
      <DiscardDialog
        open={isConfirmingDelete}
        onCancel={() => setIsConfirmingDelete(false)}
        onDiscard={onDelete}
      />
      <div
        onKeyDownCapture={onKeyDown}
        className={cn(
          'flex h-screen flex-col',
          isExpanded && 'fixed inset-0 z-40 bg-background',
        )}
      >
        {isExpanded ? (
          <h2 className="truncate px-4 pt-3 text-sm font-semibold">
            {saved.name || summarizeCommand(saved.command)}
          </h2>
        ) : (
          <>
            <CommandDetails
              command={saved}
              onSave={save}
              menu={
                <CommandMenu
                  onSaveToFile={isScript(draft) ? onSaveToFile : undefined}
                  canSaveToFile={problem === null}
                  onDuplicate={onDuplicate}
                  onDelete={() =>
                    hasUnsavedChanges ? setIsConfirmingDelete(true) : onDelete()
                  }
                />
              }
            />
            <Separator />
          </>
        )}
        {/* The same elements are used when expanded, so that the editors are not created again */}
        <div
          className={cn(
            'min-h-0 flex-1 p-4',
            isExpanded ? 'flex gap-4' : 'space-y-4 overflow-y-auto',
          )}
        >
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
            filled={tweaked ?? filled ?? { command: draft, values: [] }}
            onChangeFilled={(text) => setTweaked({ command: text, values: [] })}
            isFilledCurrent={isFilledCurrent}
            onBeforeRun={onBeforeRun}
            problem={problem}
            parameters={parameters}
            activeParameter={activeParameter}
            onClickParameter={onClickParameter}
            isExpanded={isExpanded}
            onToggleExpanded={() => setIsExpanded(!isExpanded)}
            editorName={editorName(editor)}
            onOpenInEditor={() => openInEditor(editor)}
          />
          {parameters.length > 0 && (
            <div
              className={cn(isExpanded && 'w-72 shrink-0 overflow-y-auto px-1')}
            >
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
      </div>
    </>
  );
}
