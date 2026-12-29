import { isInPlace, Place } from '@/lib/place';
import { Command } from '@/types/command';
import { Inbox } from 'lucide-react';
import { CmdStackIcon } from '../cmdStackIcon';
import { SettingsDialog } from '../settings/settings-dialog';
import { ScrollArea } from '../ui/scroll-area';
import { Separator } from '../ui/separator';
import { SidebarItem } from './sidebar-item';
import { TagTree } from './tag-tree';

interface SidebarProps {
  allCommands: Command[];
  /** The commands which match the search */
  matchingCommands: Command[];
  place: Place;
  onSelectPlace: (place: Place) => void;
  isCollapsed: boolean;
}

export function Sidebar({
  allCommands,
  matchingCommands,
  place,
  onSelectPlace,
  isCollapsed,
}: SidebarProps) {
  const count = (place: Place) =>
    matchingCommands.filter((c) => isInPlace(c, place)).length;
  const hasUntagged = allCommands.some((c) => isInPlace(c, UNTAGGED));

  return (
    <nav className="flex h-screen flex-col">
      <div className="space-y-0.5 p-2">
        <SidebarItem
          title="Your stack"
          icon={CmdStackIcon}
          count={count(ALL)}
          isActive={place.type === 'all'}
          isCollapsed={isCollapsed}
          onClick={() => onSelectPlace(ALL)}
        />
        {hasUntagged && (
          <SidebarItem
            title="Untagged"
            icon={Inbox}
            count={count(UNTAGGED)}
            isActive={place.type === 'untagged'}
            isCollapsed={isCollapsed}
            onClick={() => onSelectPlace(UNTAGGED)}
          />
        )}
      </div>
      <ScrollArea
        className="flex-1"
        onClick={(e) => {
          // Clicking the empty space below the tags deselects them
          const target = e.target as Element;
          if (!target.closest('li, h2, [data-orientation]')) onSelectPlace(ALL);
        }}
      >
        {!isCollapsed && (
          <div className="px-2 pb-4">
            <h2 className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">
              Tags
            </h2>
            <TagTree
              commands={allCommands}
              matchingCommands={matchingCommands}
              selectedTag={place.type === 'tag' ? place.tag : null}
              onSelect={(tag) => onSelectPlace({ type: 'tag', tag })}
            />
          </div>
        )}
      </ScrollArea>
      <Separator />
      <div className="p-2">
        <SettingsDialog isCollapsed={isCollapsed} />
      </div>
    </nav>
  );
}

const ALL: Place = { type: 'all' };
const UNTAGGED: Place = { type: 'untagged' };
