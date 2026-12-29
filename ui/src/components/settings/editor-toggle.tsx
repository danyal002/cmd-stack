import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { chooseOtherEditor, EditorApp, editorName } from '@/lib/editors';
import { clearError, showError, SETTINGS_ERROR } from '@/lib/notifications';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';

export function EditorToggle() {
  const [settings, refreshSettings] = useSettings();
  const [editors, setEditors] = useState<EditorApp[]>([]);

  useEffect(() => {
    invoke<EditorApp[]>('list_editors')
      .then(setEditors)
      .catch((error) => console.error(error));
  }, []);

  function setEditor(path: string) {
    invoke('write_config', { config: { ...settings, default_editor: path } })
      .then(() => {
        clearError(SETTINGS_ERROR);
        refreshSettings();
      })
      .catch((error) => showError(SETTINGS_ERROR, error));
  }

  async function onOther() {
    const other = await chooseOtherEditor();
    if (other) setEditor(other.path);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline">
          {settings.default_editor
            ? editorName(settings.default_editor)
            : 'Choose'}
          <ChevronDown />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {editors.map(({ name, path }) => (
          <DropdownMenuItem
            key={path}
            onClick={() => setEditor(path)}
            className="cursor-pointer"
          >
            {name}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onOther} className="cursor-pointer">
          Other app…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
