import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { AgentItemInfo } from './AgentItemInfo';
import type { AgentPickItem } from './AgentPickList';

// One group of the picker. Its Select all acts on the items it is given, which is what the
// search leaves of the group.
export function AgentPickerGroup({
  heading,
  items,
  selected,
  onToggle,
  className,
}: {
  heading: string;
  items: AgentPickItem[];
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
  className?: string;
}) {
  const t = useTranslations('teams.agents');
  const ids = items.map((item) => item.id);
  const allOn = ids.every((id) => selected.includes(id));

  return (
    <div className={className}>
      {heading && (
        <div className="flex items-center gap-2 py-1 ps-2">
          {items[0].icon?.('size-4 rounded-sm')}
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted-foreground">
            {heading}
          </span>
          {items.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-6 shrink-0 px-2 text-xs"
              aria-label={t(allOn ? 'clearAllIn' : 'selectAllIn', { group: heading })}
              onClick={() => onToggle(ids, !allOn)}
            >
              {t(allOn ? 'clearAll' : 'selectAll')}
            </Button>
          )}
        </div>
      )}
      {items.map((item) => (
        <div
          key={item.id}
          className="flex items-center gap-2 rounded-sm pe-2 text-sm hover:bg-accent"
        >
          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 py-1.5 ps-2">
            <Checkbox
              checked={selected.includes(item.id)}
              onCheckedChange={(on) => onToggle([item.id], on === true)}
            />
            <span className="min-w-0 flex-1 truncate">{item.name}</span>
            {item.warning && (
              <span className="shrink-0 text-xs font-medium text-warning">{item.warning}</span>
            )}
          </label>
          {item.description && <AgentItemInfo name={item.name} description={item.description} />}
        </div>
      ))}
    </div>
  );
}
