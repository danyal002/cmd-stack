import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/hooks/use-toast';
import { formatBeforeSave } from '@/lib/format';
import { Command } from '@/types/command';
import {
  FilledCommand,
  isUserProvided,
  Parameter,
  ParameterType,
} from '@/types/parameter';
import {
  useCommand,
  useCommands,
  usePendingSelection,
  useSetHasUnsavedChanges,
  useSettings,
} from '@/use-command';
import { zodResolver } from '@hookform/resolvers/zod';
import { invoke } from '@tauri-apps/api/core';
import { RefreshCwIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DiscardDialog } from '../discard-dialog';
import { ScriptEditor } from '../editor/script-editor';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormMessage,
} from '../ui/form';
import { ScrollArea } from '../ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { CommandBox } from './command-box';
import {
  CommandDetails,
  CommandDetailsForm,
  EditableField,
} from './command-details';
import { parameterInputId, ParamViewer } from './param-viewer';

interface CommandDisplayProps {
  command: Command | null;
}

export const FormSchema = z.object({
  command: z.string().min(1, {
    message: 'Command must be at least 1 character.',
  }),
  name: z.string(),
  tag: z.string(),
  note: z.string(),
  favourite: z.boolean(),
});

export function CommandDisplay({ command }: CommandDisplayProps) {
  /** The field to focus while editing, or null if not editing */
  const [editing, setEditing] = useState<EditableField | null>(null);
  const [, refreshCommands] = useCommands();
  const [settings] = useSettings();

  const values = {
    command: command?.command ?? '',
    name: command?.name ?? '',
    tag: command?.tag ?? '',
    note: command?.note ?? '',
    favourite: command?.favourite ?? false,
  };
  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    values,
    // The commands can be refreshed while editing, ex. by changing a favourite
    resetOptions: { keepDirtyValues: true },
  });

  const [, selectCommand] = useCommand();
  const [pendingSelection, setPendingSelection] = usePendingSelection();
  const setHasUnsavedChanges = useSetHasUnsavedChanges();
  const isEditing = editing !== null;
  const hasUnsavedChanges = isEditing && form.formState.isDirty;

  useEffect(() => {
    setHasUnsavedChanges(hasUnsavedChanges);
    return () => setHasUnsavedChanges(false);
  }, [hasUnsavedChanges]);

  function onDiscard() {
    selectCommand({ selected: pendingSelection });
    setPendingSelection(null);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!isEditing || !(e.metaKey || e.ctrlKey)) return;
    if (e.key !== 's' && e.key !== 'Enter') return;

    e.preventDefault();
    e.stopPropagation();
    form.handleSubmit(onSubmit)();
  }

  async function onSubmit(data: z.infer<typeof FormSchema>) {
    let problem: string | undefined;
    if (settings.format_on_save) {
      const result = await formatBeforeSave(data.command);
      data = { ...data, command: result.command };
      problem = result.problem;
    }

    invoke('update_command', { commandId: command?.id, command: data })
      .then((res) => {
        console.log(res);
        toast({
          title: 'Command updated ✅ ',
          description: problem && `Not formatted: ${problem}`,
        });

        form.reset(data);
        refreshCommands();
        setEditing(null);
      })
      .catch((error) => {
        console.log(error);
        toast({
          title: `${error} ❌`,
        });
      });
  }

  function setBlankParam(index: number, value: string) {
    // https://react.dev/learn/updating-arrays-in-state#replacing-items-in-an-array
    let newBlankParamValues = blankParamValues.map((v, i) => {
      if (i == index) {
        return value;
      } else {
        return v;
      }
    });

    setBlankParamValues(newBlankParamValues);
  }

  const [parameterRefreshNumber, setParameterRefreshNumber] =
    useState<number>(0);

  const [filledCommand, setFilledCommand] = useState<FilledCommand>({
    command: '',
    values: [],
  });
  // Null until the command has been parsed
  const [parameters, setParameters] = useState<Parameter[] | null>(null);
  const [generatedValues, setGeneratedValues] = useState<string[]>([]);
  const [blankParamValues, setBlankParamValues] = useState<string[]>([]);
  const [activeParameter, setActiveParameter] = useState<number | null>(null);

  // This effect handles parsing the parameters
  useEffect(() => {
    if (command) {
      invoke<Parameter[]>('parse_parameters', {
        command: command.command,
      })
        .then((parameters) => {
          const numberOfBlankParameters =
            parameters.filter(isUserProvided).length;

          setBlankParamValues(Array(numberOfBlankParameters).fill(''));
          setParameters(parameters);
        })
        .catch((error) => console.error(error));
    }
  }, [command?.command]);

  // This effect handles generating parameters
  useEffect(() => {
    if (command && parameters) {
      const blanks = parameters.filter(isUserProvided).length;
      const blankParamValues: string[] = Array(blanks).fill('');

      invoke<[string, string[]]>('generate_parameters', {
        command: command.command,
        blankParamValues: blankParamValues,
      })
        .then((res) => {
          const generatedValues = res[1];
          setGeneratedValues(generatedValues);
        })
        .catch((error) => console.error(error));
    }
  }, [parameters, parameterRefreshNumber]);

  // This effect handles updating the generated command based on user editing
  useEffect(() => {
    if (command && generatedValues.length == parameters?.length) {
      // Replace blank parameters
      let blankIndex = 0;
      const paramValues: string[] = parameters.map((p, index) => {
        if (!isUserProvided(p)) return generatedValues[index];

        const value = blankParamValues[blankIndex++];
        // Fall back to the default if the user has not typed anything
        return p.type === ParameterType.Default ? value || p.data.value : value;
      });

      invoke<FilledCommand>('replace_parameters', {
        command: command.command,
        paramValues: paramValues,
      })
        .then(setFilledCommand)
        .catch((error) => console.error(error));
    }
  }, [generatedValues, blankParamValues]);

  function onParameterRefresh() {
    setParameterRefreshNumber(parameterRefreshNumber + 1);
  }

  function onClickParameter(parameter: number) {
    setActiveParameter(parameter);
    document.getElementById(parameterInputId(parameter))?.focus();
  }

  function onCancelEdit() {
    setEditing(null);
    form.reset(values, { keepDirtyValues: false });
  }

  if (!command) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        No command selected
      </div>
    );
  }

  return (
    <Form {...form}>
      <DiscardDialog
        open={pendingSelection !== null}
        onCancel={() => setPendingSelection(null)}
        onDiscard={onDiscard}
      />
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        onKeyDownCapture={onKeyDown}
        className="flex h-screen flex-col"
      >
        {editing ? (
          <CommandDetailsForm control={form.control} autoFocus={editing} />
        ) : (
          <CommandDetails command={command} onEdit={setEditing} />
        )}
        <Separator />
        <ScrollArea className="flex-1">
          <div className="space-y-4 p-4">
            {editing ? (
              <FormField
                control={form.control}
                name="command"
                render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <ScriptEditor
                        label="Command"
                        value={field.value}
                        onChange={field.onChange}
                        autoFocus={editing === 'command'}
                        className="[&_.cm-editor]:max-h-[60vh]"
                        actions={
                          <div className="flex gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={onCancelEdit}
                            >
                              Cancel
                            </Button>
                            <Button type="submit" size="sm">
                              Save
                            </Button>
                          </div>
                        }
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              parameters && (
                <>
                  <CommandBox
                    command={command}
                    filled={filledCommand}
                    onChange={(text) =>
                      setFilledCommand({ command: text, values: [] })
                    }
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
                                onClick={onParameterRefresh}
                              >
                                <RefreshCwIcon size={12} />
                                <span className="sr-only">
                                  Regenerate Parameters
                                </span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>
                              Regenerate Parameters
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                      <ParamViewer
                        parameters={parameters}
                        generatedValues={generatedValues}
                        blankParamValues={blankParamValues}
                        setBlankParam={setBlankParam}
                        onFocusParameter={setActiveParameter}
                      />
                    </div>
                  )}
                </>
              )
            )}
          </div>
        </ScrollArea>
      </form>
    </Form>
  );
}
