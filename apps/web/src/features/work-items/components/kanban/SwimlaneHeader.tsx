import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import { type IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { GroupDot } from '../shared/GroupDot';

export function SwimlaneHeader({
  swimlane,
  count,
  separate,
  collapsed,
  onToggle,
}: {
  swimlane: IssueGroup;
  count: number;
  separate: boolean;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <button
      type="button"
      {...triggerProps}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'flex w-full items-center gap-2 px-4 py-1.5 text-sm font-medium text-foreground',
        !separate && 'bg-group-row',
      )}
    >
      <Chevron ref={ref} size={14} className="text-subtle-foreground" />
      <GroupDot group={swimlane} />
      {swimlane.name}
      <span className="text-xs font-normal text-subtle-foreground">{count}</span>
    </button>
  );
}
