import type { ReactNode } from 'react';
import { IntegrationIcon } from '@/components/common/IntegrationIcon';
import { cn } from '@/lib/utils';
import type { ToolIntegrationEntry } from '../../hooks/useAddTools';
import { ToolRailCount } from './ToolRailCount';

// One entry of the add-tool dialog's list: an integration, or a group of one listed apart,
// nested under the integration's row. `icon` stands in place of the integration's mark.
export function ToolRailEntry({
  entry,
  active,
  star,
  nested,
  icon,
  onOpen,
}: {
  entry: ToolIntegrationEntry;
  active: boolean;
  star: boolean;
  nested?: boolean;
  icon?: ReactNode;
  onOpen: (integrationKey: string) => void;
}) {
  const { integration, tools, pending } = entry;
  return (
    <button
      type="button"
      aria-current={active}
      onClick={() => onOpen(integration.key)}
      className={cn(
        'flex w-full items-center gap-2 rounded-md px-2 text-start text-sm transition-colors',
        nested ? 'h-8' : 'h-9',
        active
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
      )}
    >
      {icon ?? (
        <IntegrationIcon
          integration={{ ...integration, kind: 'tool' }}
          className={cn('rounded-md', nested ? 'size-5 text-[9px]' : 'size-6 text-[10px]')}
        />
      )}
      <span className="min-w-0 flex-1 truncate font-medium">{integration.label}</span>
      <ToolRailCount pending={pending.length} total={tools.length} star={star} />
    </button>
  );
}
