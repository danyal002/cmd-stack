export type Command = {
  id: string;
  last_used: number;
  name?: string;
  command: string;
  tag?: string;
  note?: string;
  favourite: boolean;
};
