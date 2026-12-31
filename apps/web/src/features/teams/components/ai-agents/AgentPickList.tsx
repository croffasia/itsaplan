import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { groupInOrder } from '@/utils/groupInOrder';
import { pickGroupHeading, pickGroupKey } from '../../utils/agentPickGroup';
import { AgentPickChips } from './AgentPickChips';
import { AgentPicker } from './AgentPicker';
import { AgentPickRow } from './AgentPickRow';

// One thing a section of the agent editor turns on for the agent: a tool, a skill, a project.
export interface AgentPickItem {
  id: number;
  name: string;
  // An item with a group shows as a chip under it, one without as a row.
  group?: string;
  // The quieter rest of its group's name: the account of a tool's integration.
  groupNote?: string;
  // Keeps apart two groups with the same name and note.
  groupKey?: string;
  // What its row says beside the name, outside a group.
  note?: string;
  // The square in front of it, at the size the class sets.
  icon?: (className: string) => ReactNode;
  description?: string | null;
  // More text the search matches, beside the name, group, note and description.
  search?: string;
  // Why it does not work, shown in place of the note.
  warning?: string;
  // Why it cannot be turned on. One already on can still be turned off.
  blocked?: string;
}

// A group the picker names although it holds no item, and what it says there.
export interface AgentPickEmptyGroup {
  heading: string;
  text: string;
}

// What a section has turned on, a group of chips per group and a row per item outside one,
// and the picker that turns the rest on and off. `footer` is given a way to close the picker,
// so an action in it can open its own dialog.
export function AgentPickList({
  items,
  emptyGroups,
  selected,
  onToggle,
  heading,
  chooseLabel,
  noneText,
  searchPlaceholder,
  removeLabel,
  footer,
}: {
  items: AgentPickItem[];
  emptyGroups?: AgentPickEmptyGroup[];
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
  heading: string;
  chooseLabel: string;
  noneText: string;
  searchPlaceholder: string;
  removeLabel: (name: string) => string;
  footer?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const isOn = (item: AgentPickItem) => selected.includes(item.id);
  const picked = items.filter(isOn);
  const groups = groupInOrder(items, pickGroupKey).filter(([, members]) => members.some(isOn));

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 border-b border-border/60 ps-2 pb-4">
        <h3 className="flex-1 text-sm font-medium">
          {heading}
          <span className="ms-1.5 text-xs font-normal text-muted-foreground tabular-nums">
            {picked.length}
          </span>
        </h3>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" size="sm" variant="secondary" className="h-8 gap-1.5">
              <Plus className="size-3.5" />
              {chooseLabel}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-96 max-w-[calc(100vw-2rem)] p-0">
            <AgentPicker
              items={items}
              emptyGroups={emptyGroups}
              selected={selected}
              onToggle={onToggle}
              searchPlaceholder={searchPlaceholder}
              footer={footer?.(() => setOpen(false))}
            />
          </PopoverContent>
        </Popover>
      </div>
      {picked.length === 0 ? (
        <p className="ps-2 text-xs text-muted-foreground">{noneText}</p>
      ) : (
        <div className="@container">
          {groups.map(([key, members]) =>
            key ? (
              <AgentPickChips
                key={key}
                heading={pickGroupHeading(members[0])}
                items={members}
                selected={selected}
                onToggle={onToggle}
                removeLabel={removeLabel}
              />
            ) : (
              members
                .filter(isOn)
                .map((item) => (
                  <AgentPickRow
                    key={item.id}
                    item={item}
                    removeLabel={removeLabel(item.name)}
                    onRemove={() => onToggle([item.id], false)}
                  />
                ))
            ),
          )}
        </div>
      )}
    </div>
  );
}
