import { Checkbox } from '@/components/ui/checkbox';
import { clearError, showError, SETTINGS_ERROR } from '@/lib/notifications';
import { useSettings } from '@/use-command';
import { invoke } from '@tauri-apps/api/core';

interface SettingCheckboxProps {
  id: string;
  setting: 'format_on_save' | 'format_on_cli_add';
}

export function SettingCheckbox({ id, setting }: SettingCheckboxProps) {
  const [settings, refreshSettings] = useSettings();

  function onChange(isEnabled: boolean) {
    invoke('write_config', { config: { ...settings, [setting]: isEnabled } })
      .then(() => {
        clearError(SETTINGS_ERROR);
        refreshSettings();
      })
      .catch((error) => showError(SETTINGS_ERROR, error));
  }

  return (
    <Checkbox
      id={id}
      checked={settings[setting]}
      onCheckedChange={(checked) => onChange(checked === true)}
    />
  );
}
