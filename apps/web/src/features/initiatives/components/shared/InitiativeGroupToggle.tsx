import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';
import { cn } from '@/lib/utils';
import InitiativeGroupLabel from './InitiativeGroupLabel';

export default function InitiativeGroupToggle({
  grouping,
  group,
  collapsed,
  onToggle,
  className,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
  collapsed: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <button
      type="button"
      {...triggerProps}
      aria-expanded={!collapsed}
      onClick={onToggle}
      className={cn(
        'flex w-full min-w-0 items-center gap-2 text-start text-sm font-medium',
        className,
      )}
    >
      <Chevron ref={ref} size={14} className="shrink-0 text-subtle-foreground rtl:-scale-x-100" />
      <InitiativeGroupLabel grouping={grouping} group={group} />
      <span className="font-normal text-subtle-foreground tabular-nums">{group.total}</span>
    </button>
  );
}
