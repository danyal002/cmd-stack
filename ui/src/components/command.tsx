'use client';

import { CommandDisplay } from '@/components/command-display/command-display';
import { CommandList } from '@/components/command-list';
import { isInPlace, Place } from '@/lib/place';
import { cn, isScript } from '@/lib/utils';
import { Command } from '@/types/command';
import { useAllCommands, useCommand, useSearch } from '@/use-command';
import { Fragment, useMemo, useState } from 'react';
import { AddDialog } from './add-dialog';
import { ListFilters, NO_FILTERS } from './list-filters';
import { SearchForm } from './search-form';
import { Sidebar } from './sidebar/sidebar';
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
  const [filters, setFilters] = useState(NO_FILTERS);
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);
  const [selectedPlace, setSelectedPlace] = useState<Place>({ type: 'all' });

  const [command] = useCommand();
  const [search] = useSearch();
  const allCommands = useAllCommands();

  // The place no longer exists once its last command is changed or deleted
  const place: Place = allCommands.some((c) => isInPlace(c, selectedPlace))
    ? selectedPlace
    : { type: 'all' };

  const sortedCommands = useMemo(() => {
    // Search results are already ordered by relevance
    if (search.trim()) return commands;
    return [...commands].sort((a, b) => b.last_used - a.last_used);
  }, [commands, search]);

  const listedCommands = sortedCommands.filter(
    (command) =>
      isInPlace(command, place) &&
      (!filters.scripts || isScript(command.command)) &&
      (!filters.favourites || command.favourite),
  );
  const hasFilters = filters.scripts || filters.favourites;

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
            'bg-muted/30',
            isCollapsed && 'transition-all duration-300 ease-in-out',
          )}
        >
          <Sidebar
            allCommands={allCommands}
            matchingCommands={commands}
            place={place}
            onSelectPlace={setSelectedPlace}
            isCollapsed={isCollapsed}
          />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel
          defaultSize={`${defaultLayout[1]}%`}
          minSize={290}
          className="flex h-screen flex-col"
        >
          <div className="flex h-[52px] shrink-0 items-center gap-2 pr-2 pl-4">
            <PlaceTitle place={place} />
            <div className="ml-auto">
              <AddDialog tag={place.type === 'tag' ? place.tag : ''} />
            </div>
          </div>
          <Separator />
          <div className="space-y-2.5 p-4 pb-3">
            <SearchForm />
            <ListFilters filters={filters} onChange={setFilters} />
          </div>
          <ScrollArea className="flex-1">
            <CommandList
              items={listedCommands}
              onClearFilters={
                hasFilters ? () => setFilters(NO_FILTERS) : undefined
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

function PlaceTitle({ place }: { place: Place }) {
  if (place.type !== 'tag') {
    return (
      <h1 className="truncate text-xl font-bold">
        {place.type === 'all' ? 'All commands' : 'Untagged'}
      </h1>
    );
  }

  const parts = place.tag.split('/');
  return (
    <h1 className="truncate text-xl font-bold" title={place.tag}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i < parts.length - 1 ? (
            <span className="font-normal text-muted-foreground">{part} / </span>
          ) : (
            part
          )}
        </Fragment>
      ))}
    </h1>
  );
}
