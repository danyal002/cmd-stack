'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { invoke } from '@tauri-apps/api/core';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { toast } from '@/hooks/use-toast';
import { formatBeforeSave } from '@/lib/format';
import { useCommands, useSettings } from '@/use-command';
import { Plus } from 'lucide-react';
import { useEffect } from 'react';
import { ScriptEditor } from './editor/script-editor';
import { Checkbox } from './ui/checkbox';
import { Separator } from './ui/separator';

const FormSchema = z.object({
  command: z.string().min(1, {
    message: 'Command must be at least 1 character.',
  }),
  name: z.string(),
  tag: z.string(),
  note: z.string(),
  favourite: z.boolean(),
});

interface AddFormProps {
  /** The initial tag */
  tag: string;
  onSuccess: () => void;
  onDirtyChange: (isDirty: boolean) => void;
}

export function AddForm({ tag, onSuccess, onDirtyChange }: AddFormProps) {
  const [, refreshCommands] = useCommands();
  const [settings] = useSettings();

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      command: '',
      name: '',
      tag,
      note: '',
      favourite: false,
    },
  });

  const { isDirty } = form.formState;
  useEffect(() => onDirtyChange(isDirty), [isDirty]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey)) return;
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

    invoke('add_command', { command: data })
      .then((res) => {
        console.log(res);
        toast({
          title: 'Command added ✅ ',
          description: problem && `Not formatted: ${problem}`,
        });

        refreshCommands();

        onSuccess();
      })
      .catch((error) => {
        console.log(error);
        toast({
          title: `${error} ❌`,
        });
      });
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        onKeyDownCapture={onKeyDown}
        className="space-y-4"
      >
        <FormField
          control={form.control}
          name="command"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Command</FormLabel>
              <FormControl>
                <ScriptEditor
                  label="Command"
                  placeholder="INSERT INTO users VALUES (@{string[5,10]}, @{int});"
                  value={field.value}
                  onChange={field.onChange}
                  autoFocus
                  className="[&_.cm-editor]:max-h-[40vh]"
                />
              </FormControl>
              <FormDescription>
                This is your command. Use multiple lines to write a script.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="Insert a random user" {...field} />
              </FormControl>
              <FormDescription>
                This is an optional name for the command.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="tag"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Tag</FormLabel>
              <FormControl>
                <Input
                  placeholder="SQL/INSERT"
                  autoCapitalize="off"
                  autoCorrect="off"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                This is your tag for the command.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="note"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Note</FormLabel>
              <FormControl>
                <Input
                  placeholder="SQL for inserting a random user"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                This is your note for the command.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="favourite"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center">
                <FormLabel className="mr-2">Favourite</FormLabel>
                <FormControl>
                  <Checkbox
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
                <FormMessage />
              </div>
              <FormDescription>Add this command to favourites.</FormDescription>
            </FormItem>
          )}
        />
        <Separator />
        <div className="flex justify-center">
          <Button className="w-1/2" type="submit">
            Add Command
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </form>
    </Form>
  );
}
