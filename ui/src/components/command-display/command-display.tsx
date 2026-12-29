import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { toast } from '@/hooks/use-toast';
import { formatBeforeSave } from '@/lib/format';
import { cn, isScript } from '@/lib/utils';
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
import { format, formatDistanceToNow } from 'date-fns';
import { Pencil, RefreshCwIcon, Save, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { DiscardDialog } from '../discard-dialog';
import { ScriptEditor } from '../editor/script-editor';
import { RemoveDialog } from '../remove-dialog';
import { Badge } from '../ui/badge';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '../ui/form';
import { Label } from '../ui/label';
import { ScrollArea } from '../ui/scroll-area';
import { Textarea } from '../ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip';
import { ParamViewer } from './param-viewer';
import { CommandActions } from './command-actions';
import { ScriptView } from './script-view';
import { Input } from '../ui/input';

interface CommandDisplayProps {
  command: Command | null;
}

const FormSchema = z.object({
  command: z.string().min(1, {
    message: 'Command must be at least 1 character.',
  }),
  name: z.string(),
  tag: z.string(),
  note: z.string(),
  favourite: z.boolean(),
});

/** Constant, so that the script is only updated when it changes */
const NO_PARAMETERS: Parameter[] = [];

function fitToContent(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = '0px';
  textarea.style.height = textarea.scrollHeight + 2 + 'px';
}

export function CommandDisplay({ command }: CommandDisplayProps) {
  const [editing, setEditing] = useState({
    note: false,
    tag: false,
    command: false,
  });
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
  const isEditing = editing.command || editing.tag || editing.note;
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

  const tagRef = useRef<HTMLInputElement | null>(null);
  const noteRef = useRef<HTMLTextAreaElement | null>(null);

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
        setEditing({
          note: false,
          tag: false,
          command: false,
        });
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
  const [indexedCommand, setIndexedCommand] = useState<string>('');

  useEffect(() => {
    if (command) {
      invoke<string>('index_blank_parameters', { command: command.command })
        .then((res) => {
          setIndexedCommand(res);
        })
        .catch((error) => console.error(error));
    }
  }, [command]);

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
  }, [command]);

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

  // These effects handles focusing the correct input when we edit anything
  useEffect(() => {
    if (editing.tag && !editing.command) tagRef.current!.focus();
  }, [editing.tag]);

  useEffect(() => {
    if (editing.note && !editing.command) noteRef.current!.focus();
  }, [editing.note]);

  function onParameterRefresh() {
    setParameterRefreshNumber(parameterRefreshNumber + 1);
  }

  function onEditing() {
    if (command) {
      setEditing({
        note: true,
        tag: true,
        command: true,
      });
    }
  }

  function onCancelEdit() {
    setEditing({
      note: false,
      tag: false,
      command: false,
    });
    form.reset(values, { keepDirtyValues: false });
  }

  const tagParts = command?.tag ? command.tag.split('/') : [];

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
        className="space-y-2"
      >
        <div className="flex h-screen flex-col">
          {command ? (
            <>
              <div className="flex items-center p-2">
                <div className="flex items-center gap-2">
                  <div className="pl-2">
                    {editing.tag ? (
                      <FormField
                        control={form.control}
                        name="tag"
                        render={({ field }) => {
                          const { ref: fieldRef, ...rest } = field;
                          return (
                            <FormItem>
                              <FormControl>
                                <Input
                                  placeholder="Add a tag"
                                  {...rest}
                                  ref={(input) => {
                                    fieldRef(input);
                                    tagRef.current = input;
                                  }}
                                  autoCapitalize="off"
                                  autoCorrect="off"
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          );
                        }}
                      />
                    ) : command.tag ? (
                      tagParts.map((tag, index) => (
                        <>
                          <Badge
                            key={index}
                            variant={
                              index == tagParts.length - 1
                                ? 'outline'
                                : 'secondary'
                            }
                            className={cn(
                              index !== tagParts.length - 1 &&
                                'text-secondary-foreground/40',
                            )}
                          >
                            {tag}
                          </Badge>
                          {index !== tagParts.length - 1 && (
                            <span className="text-xs font-semibold px-1.5">
                              /
                            </span>
                          )}
                        </>
                      ))
                    ) : (
                      <div
                        className="text-sm underline cursor-pointer w-fit"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            tag: true,
                          })
                        }
                      >
                        + Add a tag
                      </div>
                    )}
                  </div>
                </div>
                {command.last_used && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="ml-auto text-xs text-muted-foreground">
                        Last used&nbsp;
                        {formatDistanceToNow(
                          new Date(command.last_used * 1000),
                          {
                            addSuffix: true,
                          },
                        )}
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      {format(new Date(command.last_used * 1000), 'PPp')}
                    </TooltipContent>
                  </Tooltip>
                )}
                <Separator orientation="vertical" className="mx-2 h-6" />
                {!isEditing ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        type="button"
                        size="icon"
                        onClick={onEditing}
                      >
                        <Pencil className="h-4 w-4" />
                        <span className="sr-only">Edit command</span>
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Edit command</TooltipContent>
                  </Tooltip>
                ) : (
                  <>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button variant="ghost" type="submit" size="icon">
                          <Save className="h-4 w-4" />
                          <span className="sr-only">Save command</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Save command</TooltipContent>
                    </Tooltip>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          type="button"
                          size="icon"
                          onClick={onCancelEdit}
                        >
                          <X className="h-4 w-4" />
                          <span className="sr-only">Cancel editing</span>
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Cancel editing</TooltipContent>
                    </Tooltip>
                  </>
                )}
                <RemoveDialog command={command} />
              </div>
              <Separator />
              <div className="flex flex-1 overflow-hidden flex-col">
                <div className="p-4 pb-0">
                  {editing.command ? (
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem className="mb-2">
                          <FormControl>
                            <Input placeholder="Add a name" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    <div className="@container mb-3">
                      <div className="flex items-center gap-2">
                        <h2 className="min-w-0 flex-1 text-lg font-semibold break-words">
                          {command.name}
                        </h2>
                        <CommandActions
                          command={command}
                          generatedCommand={filledCommand.command}
                        />
                      </div>
                    </div>
                  )}
                  {editing.command ? (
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
                              autoFocus
                              className="[&_.cm-editor]:max-h-[60vh]"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  ) : (
                    !isScript(command.command) && (
                      <>
                        <Textarea
                          aria-label="Command to run"
                          className="min-h-0 max-h-[76px] py-[7px] bg-accent font-robotomono shadow-sm resize-none"
                          ref={fitToContent}
                          value={filledCommand.command}
                          onChange={(e) =>
                            setFilledCommand({
                              command: e.target.value,
                              values: [],
                            })
                          }
                          autoCapitalize="off"
                          autoCorrect="off"
                        />
                        <Textarea
                          className="min-h-0 py-[7px] font-robotomono resize-none border-none shadow-none disabled:cursor-auto"
                          ref={fitToContent}
                          value={indexedCommand}
                          disabled
                        />
                      </>
                    )
                  )}
                </div>
                <ScrollArea className="flex-1">
                  <div className="p-4">
                    {parameters &&
                      parameters.length > 0 &&
                      !editing.command && (
                        <>
                          <div className="flex items-center h-9">
                            <Label htmlFor="parameters">Parameters</Label>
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
                          />
                        </>
                      )}
                    {!editing.command && isScript(command.command) && (
                      <ScriptView
                        script={command.command}
                        filled={filledCommand}
                        parameters={parameters ?? NO_PARAMETERS}
                      />
                    )}
                    <FormField
                      control={form.control}
                      name="note"
                      render={({ field }) => {
                        const { ref: fieldRef, ...rest } = field;
                        return (
                          <FormItem className="mb-4">
                            <FormLabel>Note</FormLabel>
                            {command.note || editing.note ? (
                              <FormControl>
                                <Textarea
                                  className={cn(
                                    !editing.note && 'border-none shadow-none',
                                    'min-h-0 resize-none disabled:opacity-100 disabled:cursor-default',
                                  )}
                                  placeholder="Add a note"
                                  ref={(textarea) => {
                                    fieldRef(textarea);
                                    noteRef.current = textarea;
                                    fitToContent(textarea);
                                  }}
                                  disabled={!editing.note}
                                  {...rest}
                                />
                              </FormControl>
                            ) : (
                              <div
                                className="text-sm underline cursor-pointer w-fit"
                                onClick={() =>
                                  setEditing({
                                    ...editing,
                                    note: true,
                                  })
                                }
                              >
                                + Add a note
                              </div>
                            )}
                            <FormMessage />
                          </FormItem>
                        );
                      }}
                    />
                  </div>
                </ScrollArea>
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              No command selected
            </div>
          )}
        </div>
      </form>
    </Form>
  );
}
