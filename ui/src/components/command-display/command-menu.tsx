import { CopyPlus, Ellipsis, FileDown, Trash2 } from 'lucide-react';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';

interface CommandMenuProps {
  /** Only provided for scripts */
  onSaveToFile?: () => void;
  canSaveToFile: boolean;
  onDuplicate: () => void;
  onDelete: () => void;
}

export function CommandMenu({
  onSaveToFile,
  canSaveToFile,
  onDuplicate,
  onDelete,
}: CommandMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          type="button"
          size="icon"
          className="shrink-0 text-muted-foreground"
        >
          <Ellipsis />
          <span className="sr-only">More actions</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onDuplicate} className="cursor-pointer">
          <CopyPlus />
          Duplicate
        </DropdownMenuItem>
        {onSaveToFile && (
          <DropdownMenuItem
            onClick={onSaveToFile}
            disabled={!canSaveToFile}
            className="cursor-pointer"
          >
            <FileDown />
            Save to file
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={onDelete}
          className="cursor-pointer text-red-500 focus:text-red-500"
        >
          <Trash2 />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
