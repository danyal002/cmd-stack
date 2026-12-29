import { chooseOtherEditor, EditorApp, editorName } from '@/lib/editors';
import { useWrapLines } from '@/lib/line-wrapping';
import { clearError, showError, SETTINGS_ERROR } from '@/lib/notifications';
import {
  ApplicationTheme,
  DefaultTerminal,
  SettingsConfig,
  TERMINAL_NAMES,
} from '@/types/config';
import { useSettings } from '@/use-command';
import { getVersion } from '@tauri-apps/api/app';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { Settings } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SidebarItem } from '../sidebar/sidebar-item';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '../ui/dialog';
import {
  MenuSetting,
  SegmentedSetting,
  SettingGroup,
  SwitchSetting,
} from './controls';

const THEMES = [
  ApplicationTheme.System,
  ApplicationTheme.Light,
  ApplicationTheme.Dark,
].map((theme) => ({ value: theme, label: theme }));

interface SettingsDialogProps {
  isCollapsed: boolean;
}

export function SettingsDialog({ isCollapsed }: SettingsDialogProps) {
  const [, refreshSettings] = useSettings();
  const [isOpen, setIsOpen] = useState(false);

  function onOpenChange(isOpen: boolean) {
    // They may have been changed using the CLI
    if (isOpen) refreshSettings();
    setIsOpen(isOpen);
  }
  const openRef = useRef(onOpenChange);
  openRef.current = onOpenChange;

  // Also opened by the menu bar, which includes the shortcut
  useEffect(() => {
    const unlisten = listen('open-settings', () => {
      // Do not cover another dialog, such as one with a new command
      if (!document.querySelector('[role=dialog]')) openRef.current(true);
    });
    return () => {
      unlisten.then((unlisten) => unlisten());
    };
  }, []);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <SidebarItem
          title="Settings"
          icon={Settings}
          isCollapsed={isCollapsed}
        />
      </DialogTrigger>
      <DialogContent
        className="max-h-screen max-w-md overflow-y-auto"
        aria-describedby={undefined}
      >
        <DialogTitle>Settings</DialogTitle>
        <SettingsContent />
      </DialogContent>
    </Dialog>
  );
}

function SettingsContent() {
  const [settings, refreshSettings] = useSettings();
  const [wrapLines, setWrapLines] = useWrapLines();
  const [terminals, setTerminals] = useState<DefaultTerminal[]>([]);
  const [editors, setEditors] = useState<EditorApp[]>([]);
  const [version, setVersion] = useState('');

  useEffect(() => {
    const onError = (error: unknown) => console.error(error);
    invoke<DefaultTerminal[]>('installed_terminals')
      .then(setTerminals)
      .catch(onError);
    invoke<EditorApp[]>('list_editors').then(setEditors).catch(onError);
    getVersion().then(setVersion).catch(onError);
  }, []);

  function update(changes: Partial<SettingsConfig>) {
    invoke('write_config', { config: { ...settings, ...changes } })
      .then(() => {
        clearError(SETTINGS_ERROR);
        refreshSettings();
      })
      .catch((error) => showError(SETTINGS_ERROR, error));
  }

  async function onOtherEditor() {
    const editor = await chooseOtherEditor();
    if (editor) update({ default_editor: editor.path });
  }

  const terminal = settings.default_terminal ?? DefaultTerminal.Terminal;
  const editor = settings.default_editor;

  return (
    <div className="min-w-0 space-y-5">
      <SettingGroup title="Appearance">
        <SegmentedSetting
          label="Theme"
          options={THEMES}
          value={settings.application_theme}
          onChange={(theme) =>
            update({ application_theme: theme as ApplicationTheme })
          }
        />
        <SwitchSetting
          label="Wrap long lines"
          isOn={wrapLines}
          onChange={setWrapLines}
        />
      </SettingGroup>
      <SettingGroup title="Apps">
        <MenuSetting
          label="Terminal"
          options={terminals.map((terminal) => ({
            value: terminal,
            label: TERMINAL_NAMES[terminal],
          }))}
          value={terminal}
          valueLabel={TERMINAL_NAMES[terminal]}
          onChange={(terminal) =>
            update({ default_terminal: terminal as DefaultTerminal })
          }
        />
        <MenuSetting
          label="Favourite editor"
          options={editors.map(({ name, path }) => ({
            value: path,
            label: name,
          }))}
          value={editor ?? ''}
          valueLabel={editor ? editorName(editor) : 'Choose'}
          onChange={(path) => update({ default_editor: path })}
          action={{ label: 'Other app…', onClick: onOtherEditor }}
        />
      </SettingGroup>
      <SettingGroup title="Format scripts">
        <SwitchSetting
          label="When saving"
          description="In this app, after adding or editing a script"
          isOn={settings.format_on_save}
          onChange={(isOn) => update({ format_on_save: isOn })}
        />
        <SwitchSetting
          label="When adding from the CLI"
          isOn={settings.format_on_cli_add}
          onChange={(isOn) => update({ format_on_cli_add: isOn })}
        />
      </SettingGroup>
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>CmdStack {version}</span>
        <button
          type="button"
          onClick={() =>
            invoke('open_repository').catch((error) =>
              showError('The website could not be opened', error),
            )
          }
          className="cursor-pointer rounded-sm underline-offset-2 hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
        >
          GitHub
        </button>
      </div>
    </div>
  );
}
