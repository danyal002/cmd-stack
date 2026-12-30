import { cn, isScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { FilledCommand, Parameter } from '@/types/parameter';
import { Maximize2, Minimize2, SquareArrowOutUpRight, X } from 'lucide-react';
import { useRef } from 'react';
import { BarButton, WrapButton } from '../editor/bar-button';
import { CodeBar } from '../editor/code-bar';
import { FormatButton } from '../editor/format-button';
import { ScriptEditor, ScriptEditorHandle } from '../editor/script-editor';
import { ScriptViewer } from '../editor/script-viewer';
import { Button } from '../ui/button';
import { CommandActions } from './command-actions';

export type CommandTab = 'filled' | 'edit';

interface CommandBoxProps {
  command: Command;
  tab: CommandTab;
  onChangeTab: (tab: CommandTab) => void;

  /** The text being edited, which may not be saved yet */
  draft: string;
  onChangeDraft: (draft: string) => void;
  hasUnsavedChanges: boolean;
  onSave: () => void;
  onCancel: () => void;

  filled: FilledCommand;
  isFilledCurrent: boolean;
  onBeforeRun: () => Promise<string | null>;
  /** Called when a single command is changed before running it, without saving the change */
  onChangeFilled: (text: string) => void;
  /** Why the parameters cannot be filled in */
  problem: string | null;
  parameters: Parameter[];
  activeParameter: number | null;
  onClickParameter: (parameter: number) => void;

  /** Whether this fills the window */
  isExpanded: boolean;
  onToggleExpanded: () => void;

  /** The app that `onOpenInEditor` uses */
  editorName: string;
  onOpenInEditor: () => void;
}

/** Shows a command, and the actions to edit and use it */
export function CommandBox({
  command,
  tab,
  onChangeTab,
  draft,
  onChangeDraft,
  hasUnsavedChanges,
  onSave,
  onCancel,
  filled,
  isFilledCurrent,
  onBeforeRun,
  onChangeFilled,
  problem,
  parameters,
  activeParameter,
  onClickParameter,
  isExpanded,
  onToggleExpanded,
  editorName,
  onOpenInEditor,
}: CommandBoxProps) {
  const editorRef = useRef<ScriptEditorHandle>(null);

  const sizeClassName = isExpanded
    ? 'min-h-0 flex-1 [&_.cm-editor]:h-full'
    : '[&_.cm-editor]:max-h-[45vh]';

  return (
    <div
      className={cn(
        'script-editor',
        isExpanded && 'flex min-h-0 min-w-0 flex-1 flex-col',
      )}
    >
      <CodeBar>
        <div className="flex rounded-md bg-muted p-0.5 text-xs">
          <TabButton
            isActive={tab === 'filled'}
            onClick={() => onChangeTab('filled')}
          >
            {parameters.length > 0 ? 'Filled in' : 'View'}
          </TabButton>
          <TabButton
            isActive={tab === 'edit'}
            onClick={() => {
              onChangeTab('edit');
              editorRef.current?.focus();
            }}
          >
            Edit
            {hasUnsavedChanges && (
              <>
                <span
                  aria-hidden
                  className="ml-1.5 inline-block size-1.5 rounded-full bg-current align-middle"
                />
                <span className="sr-only"> (unsaved changes)</span>
              </>
            )}
          </TabButton>
        </div>
        <div className="flex items-center gap-1">
          <BarButton
            icon={isExpanded ? Minimize2 : Maximize2}
            label={isExpanded ? 'Shrink (Esc)' : 'Expand'}
            onClick={() => {
              onToggleExpanded();
              // Continue where the cursor was
              if (tab === 'edit') editorRef.current?.focus();
            }}
          />
          {/* These can be found by expanding if there is no space */}
          <BarButton
            icon={SquareArrowOutUpRight}
            label={`Open in ${editorName}`}
            onClick={onOpenInEditor}
            className="hidden @sm:inline-flex"
          />
          <WrapButton className="hidden @sm:inline-flex" />
          {tab === 'edit' && (
            <FormatButton
              text={draft}
              onFormat={() => editorRef.current?.format()}
            />
          )}
          {hasUnsavedChanges ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onCancel}
                className="px-2 @sm:px-3"
              >
                <X className="@sm:hidden" />
                <span className="sr-only @sm:not-sr-only">Cancel</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={onSave}
                disabled={!draft.trim()}
              >
                Save
              </Button>
            </>
          ) : (
            <CommandActions
              command={command}
              generatedCommand={filled.command}
              isCurrent={isFilledCurrent}
              onBeforeRun={onBeforeRun}
              isInvalid={problem !== null}
            />
          )}
        </div>
      </CodeBar>
      {/* Kept while hidden, so that the cursor and undo history are not lost */}
      <ScriptEditor
        ref={editorRef}
        label="Command"
        value={draft}
        onChange={onChangeDraft}
        isEmbedded
        className={cn(sizeClassName, tab !== 'edit' && 'hidden')}
      />
      {tab === 'filled' &&
        (problem ? (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            Fix the parameter which is underlined in the Edit tab to see the
            result. <span className="text-destructive">{problem}.</span>
          </p>
        ) : (
          <ScriptViewer
            label="Command to run"
            script={filled.command}
            values={filled.values}
            parameters={parameters}
            activeParameter={activeParameter}
            onClickParameter={onClickParameter}
            onDoubleClick={(position) => {
              onChangeTab('edit');
              editorRef.current?.focusAt(filled, position);
            }}
            onChange={isScript(draft) ? undefined : onChangeFilled}
            // Whether it can be changed is only applied when it is created
            key={String(isScript(draft))}
            className={sizeClassName}
          />
        ))}
    </div>
  );
}

interface TabButtonProps {
  isActive: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

function TabButton({ isActive, onClick, children }: TabButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      className={cn(
        'whitespace-nowrap rounded-sm px-2.5 py-1 font-medium text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring',
        isActive && 'bg-background text-foreground shadow-sm',
      )}
    >
      {children}
    </button>
  );
}
