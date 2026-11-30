import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import { cn } from '@/lib/utils';
import type { ToolIntegrationEntry } from '../../hooks/useAddTools';
import type { ToolRailRow } from '../../utils/toolCatalog';
import { ToolRailCount } from './ToolRailCount';
import { ToolRailEntry } from './ToolRailEntry';

// An integration that lists its groups apart: its row folds its entries under it. It is folded
// until opened, and open while a search runs; opened, it opens its first entry. It comes open
// when it holds the open entry, as when a credential added moves it to another section.
export function ToolRailFold({
  row,
  activeKey,
  searching,
  onOpen,
}: {
  row: ToolRailRow<ToolIntegrationEntry>;
  activeKey: string | null;
  searching: boolean;
  onOpen: (integrationKey: string) => void;
}) {
  const holds = row.entries.some((e) => e.integration.key === activeKey);
  const [expanded, setExpanded] = useState(holds);
  const open = searching || expanded;
  const pending = row.entries.reduce((n, e) => n + e.pending.length, 0);
  const total = row.entries.reduce((n, e) => n + e.tools.length, 0);
  // Open, the entry under it is the one marked; folded, the row stands for it.
  let tone = 'text-muted-foreground hover:bg-muted/60 hover:text-foreground';
  if (holds) tone = open ? 'text-foreground hover:bg-muted/60' : 'bg-muted text-foreground';

  function toggle() {
    if (open && !searching) return setExpanded(false);
    setExpanded(true);
    if (!holds) onOpen(row.entries[0].integration.key);
  }

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className={cn(
          'flex h-9 w-full items-center gap-2 rounded-md px-2 text-start text-sm transition-colors',
          tone,
        )}
      >
        <IntegrationIcon
          integration={{ label: row.label, icon: row.icon, kind: 'tool' }}
          className="size-6 rounded-md text-[10px]"
        />
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <span className="truncate font-medium">{row.label}</span>
          <ChevronRight
            aria-hidden
            className={cn('size-3.5 shrink-0 opacity-60 transition-transform', open && 'rotate-90')}
          />
        </span>
        <ToolRailCount pending={pending} total={total} star={row.recommended} />
      </button>
      {open && (
        <div className="space-y-0.5 ps-4 pt-0.5">
          {row.entries.map((entry) => (
            <ToolRailEntry
              key={entry.integration.key}
              entry={entry}
              active={entry.integration.key === activeKey}
              star={false}
              nested
              onOpen={onOpen}
            />
          ))}
        </div>
      )}
    </>
  );
}
