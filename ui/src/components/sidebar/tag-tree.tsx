import { hasTag } from '@/lib/place';
import { cn } from '@/lib/utils';
import { Command } from '@/types/command';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { SidebarCount, sidebarRowClassName } from './sidebar-item';

interface TagNode {
  /** Includes the parent tags. ex. `git/branch` */
  tag: string;
  name: string;
  children: TagNode[];
}

function buildTree(commands: Command[]): TagNode[] {
  const root: TagNode[] = [];
  for (const { tag } of commands) {
    let siblings = root;
    let parent = '';
    for (const name of tag?.split('/') ?? []) {
      const tag = parent ? `${parent}/${name}` : name;
      let node = siblings.find((node) => node.name === name);
      if (!node) {
        node = { tag, name, children: [] };
        siblings.push(node);
        siblings.sort((a, b) => a.name.localeCompare(b.name));
      }
      siblings = node.children;
      parent = tag;
    }
  }
  return root;
}

interface TagTreeProps {
  commands: Command[];
  /** Used for the counts. Tags without any of these commands are dimmed */
  matchingCommands: Command[];
  selectedTag: string | null;
  onSelect: (tag: string) => void;
}

export function TagTree({ commands, ...props }: TagTreeProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const tree = useMemo(
    () => buildTree(commands.filter((command) => command.tag)),
    [commands],
  );

  function onToggle(tag: string) {
    const newExpanded = new Set(expanded);
    if (!newExpanded.delete(tag)) newExpanded.add(tag);
    setExpanded(newExpanded);
  }

  return (
    <TagList nodes={tree} expanded={expanded} onToggle={onToggle} {...props} />
  );
}

interface TagListProps extends Omit<TagTreeProps, 'commands'> {
  nodes: TagNode[];
  expanded: ReadonlySet<string>;
  onToggle: (tag: string) => void;
}

function TagList({ nodes, ...props }: TagListProps) {
  const { matchingCommands, selectedTag, onSelect, expanded, onToggle } = props;

  return (
    <ul>
      {nodes.map(({ tag, name, children }) => {
        const count = matchingCommands.filter((c) => hasTag(c, tag)).length;
        const isActive = tag === selectedTag;
        const isExpanded = expanded.has(tag);

        return (
          <li key={tag}>
            <div className="relative">
              <button
                type="button"
                aria-current={isActive || undefined}
                onClick={() => {
                  onSelect(tag);
                  // Clicking the selected tag again closes it
                  if (isActive || !isExpanded) onToggle(tag);
                }}
                className={cn(
                  sidebarRowClassName(isActive),
                  'gap-2.5 pr-2.5 pl-8',
                  isActive && 'font-medium',
                )}
              >
                <span className={cn('truncate', count === 0 && 'opacity-40')}>
                  {name}
                </span>
                {count > 0 && <SidebarCount count={count} />}
              </button>
              {children.length > 0 && (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => onToggle(tag)}
                  className="absolute inset-y-1 left-1.5 flex w-6 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
                >
                  <ChevronRight
                    className={cn(
                      'size-3.5 transition-transform',
                      isExpanded && 'rotate-90',
                    )}
                  />
                  <span className="sr-only">
                    {isExpanded ? 'Collapse' : 'Expand'} {tag}
                  </span>
                </button>
              )}
            </div>
            {isExpanded && children.length > 0 && (
              <div className="ml-4">
                <TagList nodes={children} {...props} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
