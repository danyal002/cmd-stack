'use client';

import { cmdStackIcon, cmdStackIconWithText } from '@/components/cmdStackIcon';
import { CommandDisplay } from '@/components/command-display/command-display';
import { CommandList } from '@/components/command-list';
import { Nav } from '@/components/nav';
import { TagTree } from '@/components/tag-tree';
import { cn } from '@/lib/utils';
import { Command } from '@/types/command';
import { useAllCommands, useCommand, useSearch } from '@/use-command';
import { File, ListFilter, Star, Tags, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AddDialog } from './add-dialog';
import { SearchForm } from './search-form';
import { SettingsDialog } from './settings/settings-dialog';
import { Badge } from './ui/badge';
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from './ui/resizable';
import { ScrollArea } from './ui/scroll-area';
import { Separator } from './ui/separator';
import { TooltipProvider } from './ui/tooltip';

interface MainCommandPageProps {
  commands: Command[];
  defaultLayout: number[] | undefined;
  defaultCollapsed?: boolean;
  /** In pixels */
  navCollapsedSize: number;
}

export function MainCommandPage({
  commands,
  defaultLayout = [20, 32, 48],
  defaultCollapsed = false,
  navCollapsedSize,
}: MainCommandPageProps) {
  const [favouriteFilter, setFavouriteFilter] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const [selectedTagId, setSelectedTagId] = useState<string | undefined>();

  const [command] = useCommand();
  const [search] = useSearch();
  const allCommands = useAllCommands();

  const handleClickTag = (tagId: string | undefined) => {
    setSelectedTagId(tagId);
  };

  const handleDeselectTag = () => {
    setSelectedTagId(undefined);
  };

  const handleClickTagPanel = (e: React.MouseEvent) => {
    // Only clicks on empty space deselect the tag, not on the tags or the scrollbar
    const target = e.target as Element;
    if (!target.closest('li, [data-orientation]')) handleDeselectTag();
  };

  const sortedCommands = useMemo(() => {
    // Search results are already ordered by relevance
    if (search.trim()) return commands;
    return [...commands].sort((a, b) => b.last_used - a.last_used);
  }, [commands, search]);

  const tagFilteredCommands = selectedTagId
    ? sortedCommands.filter(
        (command) => command.tag && command.tag.startsWith(selectedTagId),
      )
    : sortedCommands;

  return (
    <TooltipProvider delayDuration={0}>
      <ResizablePanelGroup
        orientation="horizontal"
        className="h-full items-stretch"
      >
        <ResizablePanel
          defaultSize={`${defaultLayout[0]}%`}
          collapsedSize={navCollapsedSize}
          collapsible={true}
          minSize={165}
          maxSize="20%"
          onResize={({ inPixels }) =>
            setIsCollapsed(Math.floor(inPixels) <= navCollapsedSize)
          }
          className={cn(
            isCollapsed && 'transition-all duration-300 ease-in-out',
            'flex h-screen flex-col',
          )}
        >
          <div
            className={cn(
              'flex h-[52px] items-center justify-center',
              isCollapsed ? 'h-[52px]' : 'px-2',
            )}
          >
            <div className={cn('flex gap-2 [&_svg]:h-8')}>
              {isCollapsed ? cmdStackIcon : cmdStackIconWithText}
            </div>
          </div>
          <Separator />
          <Nav
            isCollapsed={isCollapsed}
            links={[
              {
                title: 'Commands',
                label: tagFilteredCommands.length.toString(),
                icon: File,
                variant: !favouriteFilter ? 'default' : 'ghost',
                onClick() {
                  setFavouriteFilter(false);
                },
              },
              {
                title: 'Favourites',
                label: tagFilteredCommands
                  .filter((item) => item.favourite)
                  .length.toString(),
                icon: Star,
                variant: favouriteFilter ? 'default' : 'ghost',
                onClick() {
                  setFavouriteFilter(true);
                },
              },
            ]}
          />
          <Separator />
          <div onClick={handleDeselectTag}>
            <Nav
              isCollapsed={isCollapsed}
              links={[
                {
                  title: 'All Tags',
                  icon: Tags,
                  variant: 'ghost',
                  onClick() {},
                },
              ]}
            />
          </div>
          {!isCollapsed && (
            <ScrollArea className="flex-1" onClick={handleClickTagPanel}>
              <TagTree
                commands={allCommands}
                matchingCommands={commands}
                selectedTagId={selectedTagId}
                handleSelectedTagIdChange={handleClickTag}
              />
            </ScrollArea>
          )}
          <Separator />
          <SettingsDialog isCollapsed={isCollapsed} />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel
          defaultSize={`${defaultLayout[1]}%`}
          minSize={290}
          className="flex h-screen flex-col"
        >
          <div className="flex items-center pl-4 pr-2 py-2">
            <h1 className="text-xl font-bold cursor-default">Commands</h1>
            <div className="ml-auto">
              <AddDialog />
            </div>
          </div>
          <Separator />
          <div className="bg-background/95 p-4 backdrop-blur-sm supports-backdrop-filter:bg-background/60">
            <SearchForm />
          </div>
          {selectedTagId && (
            <div className="flex gap-2 px-4 mb-2 items-center">
              <ListFilter size={12} />
              <Badge variant="secondary" className="gap-1 pr-1">
                {selectedTagId}
                <button
                  type="button"
                  onClick={handleDeselectTag}
                  className="rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <X className="h-3 w-3" />
                  <span className="sr-only">Clear tag filter</span>
                </button>
              </Badge>
            </div>
          )}
          <ScrollArea className="flex-1">
            <CommandList
              items={
                favouriteFilter
                  ? tagFilteredCommands.filter((item) => item.favourite)
                  : tagFilteredCommands
              }
            />
          </ScrollArea>
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={`${defaultLayout[2]}%`} minSize="30%">
          <CommandDisplay
            // Each command has its own form, so that edits are never saved to another one
            key={command.selected}
            command={
              allCommands.find((item) => item.id === command.selected) || null
            }
          />
        </ResizablePanel>
      </ResizablePanelGroup>
    </TooltipProvider>
  );
}
