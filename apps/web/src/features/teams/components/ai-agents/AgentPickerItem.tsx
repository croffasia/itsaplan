import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { AgentItemInfo } from './AgentItemInfo';
import type { AgentPickItem } from './AgentPickList';

// One item of the picker. One that cannot be turned on keeps its box in the tab order, so the
// reason shows on focus as well as on hover.
export function AgentPickerItem({
  item,
  on,
  onToggle,
}: {
  item: AgentPickItem;
  on: boolean;
  onToggle: (on: boolean) => void;
}) {
  const blocked = !on && !!item.blocked;
  const choice = (
    <label
      className={cn(
        'flex min-w-0 flex-1 items-center gap-2.5 py-1.5 ps-2',
        blocked ? 'cursor-not-allowed text-muted-foreground' : 'cursor-pointer',
      )}
    >
      <Checkbox
        checked={on}
        aria-disabled={blocked || undefined}
        className={cn(blocked && 'cursor-not-allowed opacity-50')}
        onCheckedChange={(next) => {
          if (!blocked) onToggle(next === true);
        }}
      />
      <span className="min-w-0 flex-1 truncate">{item.name}</span>
      {item.warning && (
        <span className="shrink-0 text-xs font-medium text-warning">{item.warning}</span>
      )}
    </label>
  );

  return (
    <div className="flex items-center gap-2 rounded-sm pe-2 text-sm hover:bg-accent">
      {blocked ? (
        <Tooltip>
          <TooltipTrigger asChild>{choice}</TooltipTrigger>
          <TooltipContent side="left" className="max-w-72">
            {item.blocked}
          </TooltipContent>
        </Tooltip>
      ) : (
        choice
      )}
      {item.description && <AgentItemInfo name={item.name} description={item.description} />}
    </div>
  );
}
