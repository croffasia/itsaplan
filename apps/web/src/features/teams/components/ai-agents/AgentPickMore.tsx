import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { AgentPickItem } from './AgentPickList';
import { AgentPickerGroup } from './AgentPickerGroup';

// The last chip of a group: how many of its items can be turned on, and a picker of those. The
// picker keeps the items that were off when it opened, so one turned on stays in it to be
// cleared again, and an item that was already on is never turned off here without the
// confirmation the chips ask for. The chip stays while its picker is open.
export function AgentPickMore({
  heading,
  items,
  selected,
  onToggle,
}: {
  heading: string;
  items: AgentPickItem[];
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
}) {
  const t = useTranslations('teams.agents');
  const [shown, setShown] = useState<number[] | null>(null);
  const offIds = items
    .filter((item) => !item.blocked && !selected.includes(item.id))
    .map((item) => item.id);
  if (offIds.length === 0 && !shown) return null;

  return (
    <Popover open={shown !== null} onOpenChange={(open) => setShown(open ? offIds : null)}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t('chooseMoreIn', { count: offIds.length, group: heading })}
          className="h-7 gap-1 px-2 text-muted-foreground tabular-nums"
        >
          <Plus className="size-3.5" />
          {offIds.length}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] p-1">
        <AgentPickerGroup
          heading={heading}
          items={items.filter((item) => shown?.includes(item.id))}
          selected={selected}
          onToggle={onToggle}
          className="max-h-80 overflow-y-auto"
        />
      </PopoverContent>
    </Popover>
  );
}
