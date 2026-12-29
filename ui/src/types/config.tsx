export enum CliPrintStyle {
  All = 'All',
  CommandsOnly = 'CommandsOnly',
}

export enum ApplicationTheme {
  Dark = 'Dark',
  Light = 'Light',
  System = 'System',
}

export enum DefaultTerminal {
  Iterm = 'Iterm',
  Ghostty = 'Ghostty',
  Terminal = 'Terminal',
}

export const TERMINAL_NAMES: Record<DefaultTerminal, string> = {
  [DefaultTerminal.Iterm]: 'iTerm',
  [DefaultTerminal.Ghostty]: 'Ghostty',
  [DefaultTerminal.Terminal]: 'Terminal',
};

export type SettingsConfig = {
  cli_print_style: CliPrintStyle;
  cli_display_limit: number;
  param_string_length_min: number;
  param_string_length_max: number;
  param_int_range_min: number;
  param_int_range_max: number;
  application_theme: ApplicationTheme;
  /** Not set if the user has not chosen one yet */
  default_terminal?: DefaultTerminal;
  /** The path of the app. Not set if the user has not chosen one yet */
  default_editor?: string;
  format_on_save: boolean;
  format_on_cli_add: boolean;
};
