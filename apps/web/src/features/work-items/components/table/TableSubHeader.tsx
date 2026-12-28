import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import { type IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { GroupDot } from '../shared/GroupDot';
import { TableDropZone } from './TableDropZone';

// A sub-group header row (only present when sub-grouped). A drop onto it appends
// to the sub-group's bucket.
export function TableSubHeader({
  sub,
  count,
  separate,
  collapsed,
  dropId,
  section,
  onDrop,
  onToggle,
}: {
  sub: IssueGroup;
  count: number;
  separate: boolean;
  collapsed: boolean;
  dropId: string;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  onToggle: () => void;
}) {
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <TableDropZone
      id={dropId}
      section={section}
      onDrop={onDrop}
      className="flex items-center py-1 ps-9 pe-4"
    >
      <button
        type="button"
        {...triggerProps}
        onClick={onToggle}
        className={cn(
          'flex items-center gap-2 font-medium',
          separate ? 'text-sm text-foreground' : 'text-xs text-muted-foreground',
        )}
      >
        <Chevron ref={ref} size={12} className="text-subtle-foreground" />
        <GroupDot group={sub} />
        {sub.name}
        <span className="text-xs font-normal text-subtle-foreground">{count}</span>
      </button>
    </TableDropZone>
  );
}
