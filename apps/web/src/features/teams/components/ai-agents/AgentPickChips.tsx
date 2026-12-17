import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import ConfirmDialog from '@/components/common/overlay/ConfirmDialog';
import type { AgentPickItem } from './AgentPickList';
import { AgentPickMore } from './AgentPickMore';

// One group of what is turned on for the agent, as chips. `items` is the whole group, so the
// last chip can offer the items still off. Turning an item or the group off asks first. The
// remove buttons show on hover where there is a pointer, and stay visible on touch screens.
export function AgentPickChips({
  heading,
  items,
  selected,
  onToggle,
  removeLabel,
}: {
  heading: string;
  items: AgentPickItem[];
  selected: number[];
  onToggle: (ids: number[], on: boolean) => void;
  removeLabel: (name: string) => string;
}) {
  const t = useTranslations('teams.agents');
  const [removing, setRemoving] = useState<{ ids: number[]; title: string } | null>(null);
  const [first] = items;
  const on = items.filter((item) => selected.includes(item.id));
  const warnings = [...new Set(on.flatMap((item) => (item.warning ? [item.warning] : [])))];

  return (
    <div className="group/set grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1.5 border-t border-border/40 py-2 ps-2 first:border-t-0 @xl:grid-cols-[12rem_minmax(0,1fr)_auto]">
      <div className="flex min-h-7 min-w-0 items-center gap-2.5">
        {first.icon?.('size-6 rounded-md')}
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm">
            <span className="font-medium">{first.group}</span>
            {first.groupNote && <span className="text-muted-foreground"> {first.groupNote}</span>}
          </span>
          {warnings.length > 0 && (
            <span className="truncate text-xs font-medium text-warning">
              {warnings.join(' · ')}
            </span>
          )}
        </span>
      </div>
      <div className="col-span-2 row-start-2 flex flex-wrap gap-1.5 @xl:col-span-1 @xl:col-start-2 @xl:row-start-1">
        {on.map((item) => (
          <span
            key={item.id}
            title={item.warning}
            className={`group/chip inline-flex h-7 max-w-full items-center gap-1 rounded-md ps-2.5 pe-1 text-sm ${item.warning ? 'bg-muted/30 text-muted-foreground/70' : 'bg-muted/60'}`}
          >
            <span className="truncate">{item.name}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-5 rounded-sm text-muted-foreground focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover/chip:opacity-100"
              aria-label={removeLabel(item.name)}
              onClick={() =>
                setRemoving({ ids: [item.id], title: t('turnOffConfirm', { name: item.name }) })
              }
            >
              <X className="size-3" />
            </Button>
          </span>
        ))}
        <AgentPickMore heading={heading} items={items} selected={selected} onToggle={onToggle} />
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="col-start-2 row-start-1 size-7 text-muted-foreground focus-visible:opacity-100 @xl:col-start-3 pointer-fine:opacity-0 pointer-fine:group-hover/set:opacity-100"
        aria-label={t('turnOffAllIn', { group: heading })}
        onClick={() =>
          setRemoving({
            ids: on.map((item) => item.id),
            title: t('turnOffAllConfirm', { group: heading }),
          })
        }
      >
        <X className="size-4" />
      </Button>
      {removing && (
        <ConfirmDialog
          title={removing.title}
          confirmLabel={t('turnOffAction')}
          destructive={false}
          onConfirm={async () => {
            onToggle(removing.ids, false);
            setRemoving(null);
          }}
          onClose={() => setRemoving(null)}
        >
          <p className="text-sm text-muted-foreground">{t('turnOffConfirmHint')}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
