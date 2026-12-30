/**
 * Replaces the Rust backend in the browser. It only behaves like the real one as far as the tests
 * need it to, ex. it only knows the `?{}`, `?{name}`, `?{name=default}` and
 * `?{name=@choice[a,b]}`, `?{@unix}`
 * and `?{@port}` parameters. Everything else about parameters is covered by the tests in Rust.
 */

export interface FakeCommand {
  id: number;
  last_used: number;
  name: string | null;
  command: string;
  tag: string | null;
  note: string | null;
  favourite: boolean;
}

export interface BackendOptions {
  commands: Partial<FakeCommand>[];
  config: Record<string, unknown>;
  /** Changes from when the app stopped, by the ID of the command */
  recovered: Record<number, string>;
}

export interface FakeBackend {
  commands: FakeCommand[];
  config: Record<string, unknown>;
  /** Every call, in order */
  calls: { name: string; args: any }[];
  /** The names of functions which should fail */
  failing: Set<string>;
  /** The names of functions which should wait until they are removed from this */
  paused: Set<string>;
  /** The files that are open in the user's editor, by the ID of the command */
  editorFiles: Record<number, string>;
  copied: string | null;
  /** The value of `?{@unix}` parameters */
  time: string;
  /** The port which is free */
  port: string;
  unsavedChanges: Record<number, string>;
  hasQuit: boolean;
  /** Sends an event, as if it came from the backend */
  emit: (event: string) => void;
}

declare global {
  interface Window {
    backend: FakeBackend;
  }
}

/** Runs in the browser before the app, so this cannot use anything outside of it */
export function installBackend({
  commands,
  config,
  recovered,
}: BackendOptions) {
  const backend: FakeBackend = {
    commands: commands.map((command, i) => ({
      id: i + 1,
      last_used: 1_700_000_000 - i,
      name: null,
      command: 'ls',
      tag: null,
      note: null,
      favourite: false,
      ...command,
    })),
    config: {
      application_theme: 'Light',
      default_terminal: 'Terminal',
      default_editor: '/Applications/Zed.app',
      format_on_save: false,
      format_on_cli_add: false,
      ...config,
    },
    calls: [],
    failing: new Set(),
    paused: new Set(),
    editorFiles: {},
    copied: null,
    time: '1',
    port: '3000',
    unsavedChanges: {},
    hasQuit: false,
    emit(event) {
      listeners.filter((l) => l.event === event).forEach((l) => l.callback());
    },
  };
  // The backend leaves out anything which was not chosen yet
  for (const [key, value] of Object.entries(backend.config)) {
    if (value === null) delete backend.config[key];
  }
  window.backend = backend;

  const callbacks: ((event: unknown) => void)[] = [];
  const listeners: { event: string; callback: () => void }[] = [];
  let nextId = 1000;

  const find = (id: number) => backend.commands.findIndex((c) => c.id === id);

  function parse(text: string) {
    if (/\?\{[^}]*$/m.test(text)) throw 'Missing }';
    const parameters = new Map<string, any>();
    let blankCount = 0;
    for (const [, content] of text.matchAll(/\?\{([^}]*)\}/g)) {
      const [, name, value] = content.match(/^(\w+)=(.*)$/) ?? [];
      if (content === '@unix') {
        const data = { milliseconds: false };
        parameters.set(content, { name: null, type: 'Unix', data });
      } else if (content === '@port') {
        const data = { min: 1, max: 9999 };
        parameters.set(content, { name: null, type: 'Port', data });
      } else if (content === '') {
        parameters.set(`#${blankCount++}`, { name: null, type: 'Blank' });
      } else if (name && value.startsWith('@choice[')) {
        const options = value.slice(8, -1).split(',');
        parameters.set(name, { name, type: 'Choice', data: { options } });
      } else if (name) {
        parameters.set(name, { name, type: 'Default', data: { value } });
      } else if (!parameters.has(content)) {
        const data = { value: content };
        parameters.set(content, { name: null, type: 'Default', data });
      }
    }
    return parameters;
  }

  /** The value of parameters which the user does not provide */
  const generated = (): Record<string, string> => ({
    '@unix': backend.time,
    '@port': backend.port,
  });

  /** Every place where a parameter is used, with its name in `parse` */
  function usages(text: string) {
    let blankCount = 0;
    return [...text.matchAll(/\?\{([^}]*)\}/g)].map((match) => ({
      index: match.index,
      length: match[0].length,
      name: match[1] === '' ? `#${blankCount++}` : match[1].replace(/=.*$/, ''),
      isDefinition: match[1].includes('='),
    }));
  }

  const functions: Record<string, (args: any) => unknown> = {
    list_commands: () =>
      [...backend.commands].sort((a, b) => b.last_used - a.last_used),
    search_commands: ({ search }) =>
      backend.commands.filter((c) =>
        `${c.name} ${c.command} ${c.tag}`.includes(search),
      ),
    add_command: ({ command }) => {
      parse(command.command);
      const id = nextId++;
      backend.commands.push({ ...command, id, last_used: 1_700_000_000 + id });
      return id;
    },
    update_command: ({ commandId, command }) => {
      parse(command.command);
      const { name, tag, note, favourite } = command;
      const text = command.command.trim();
      Object.assign(backend.commands[find(commandId)], {
        ...{ name, tag, note, favourite },
        command: text,
      });
    },
    delete_command: ({ command }) =>
      backend.commands.splice(find(command.id), 1)[0],
    restore_command: ({ command }) => {
      backend.commands.push(command);
    },
    update_command_last_used: () => {},

    parse_parameters: ({ command }) => [...parse(command).values()],
    analyze_parameters: ({ command }) => {
      if (/\?\{[^}]*$/m.test(command)) return [];
      const parameters = parse(command);
      return usages(command).map(({ index, length, name, isDefinition }) => ({
        from: index,
        to: index + length,
        is_definition: isDefinition,
        parameter: parameters.get(name),
        problem: null,
      }));
    },
    generate_parameters: ({ command }) => [
      '',
      [...parse(command).keys()].map((key) => generated()[key] ?? ''),
    ],
    update_times: ({ command, paramValues }) =>
      [...parse(command).keys()].map((key, i) =>
        key === '@unix' ? backend.time : paramValues[i],
      ),
    replace_used_ports: ({ command, paramValues }) =>
      [...parse(command).keys()].map((key, i) =>
        key === '@port' ? backend.port : paramValues[i],
      ),
    replace_parameters: ({ command, paramValues }) => {
      const names = [...parse(command).keys()];
      const values: { from: number; to: number; parameter: number }[] = [];
      let text = '';
      let lastEnd = 0;
      for (const { index, length, name } of usages(command)) {
        text += command.slice(lastEnd, index);
        lastEnd = index + length;
        const parameter = names.indexOf(name);
        const from = text.length;
        text += paramValues[parameter];
        values.push({ from, to: text.length, parameter });
      }
      return { command: text + command.slice(lastEnd), values };
    },
    format_script: ({ script }) => `${script}\n# formatted`,

    execute_in_terminal: () => {},
    save_script: () => '/Users/me/script.sh',
    open_in_editor: ({ commandId, text }) => {
      backend.editorFiles[commandId] = text;
      return text;
    },
    read_editor_changes: ({ commandId }) =>
      backend.editorFiles[commandId] ?? null,

    set_unsaved_changes: ({ changes }) => {
      backend.unsavedChanges = changes;
    },
    recover_unsaved_changes: () => recovered,
    quit: () => {
      backend.hasQuit = true;
    },

    read_config: () => backend.config,
    write_config: ({ config }) => {
      backend.config = config;
    },
    installed_terminals: () => ['Ghostty', 'Terminal'],
    list_editors: () => [
      { name: 'Zed', path: '/Applications/Zed.app', is_git_editor: false },
      { name: 'Nova', path: '/Applications/Nova.app', is_git_editor: true },
    ],

    'plugin:app|version': () => '1.2.3',
    'plugin:event|listen': ({ event, handler }) => {
      listeners.push({
        event,
        callback: () => callbacks[handler]({ payload: null }),
      });
      return listeners.length;
    },
    'plugin:event|unlisten': () => {},
  };

  Object.assign(window, {
    __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
    __TAURI_INTERNALS__: {
      transformCallback: (callback: () => void) => callbacks.push(callback) - 1,
      async invoke(name: string, args: any) {
        backend.calls.push({ name, args: structuredClone(args) });
        while (backend.paused.has(name)) {
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        if (backend.failing.has(name)) throw `${name} failed`;
        if (!functions[name]) throw `Unknown function: ${name}`;
        return structuredClone((await functions[name](args)) ?? null);
      },
    },
  });

  Object.defineProperty(navigator, 'clipboard', {
    value: {
      async writeText(text: string) {
        if (backend.failing.has('clipboard')) throw new Error('Not allowed');
        backend.copied = text;
      },
    },
  });

  // The web view that macOS provides for apps does not have this, unlike the test browser
  delete (window as any).requestIdleCallback;
  delete (Window.prototype as any).requestIdleCallback;
}
