import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/hooks/use-toast';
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
        toast({
          title: 'Settings updated ✅ ',
        });
        refreshSettings();
      })
      .catch((error) => {
        console.error(error);
        toast({
          title: `${error} ❌`,
        });
      });
  }

  return (
    <Checkbox
      id={id}
      checked={settings[setting]}
      onCheckedChange={(checked) => onChange(checked === true)}
    />
  );
}
