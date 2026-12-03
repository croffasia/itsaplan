import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import { useDroppable } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import { DEFAULT_COLOR, type IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { GroupDot } from '../shared/GroupDot';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { GROUP_H } from '../../utils/timeline';

// A group header row. A row dropped onto it is appended to the group, which
// reassigns the selected grouping field. `selectIds` are the group's issues for its
// select-all toggle, null in a read-only share.
export function TimelineGroupRow({
  group,
  count,
  collapsed,
  aggregateRect,
  labelW,
  trackWidth,
  disabled,
  onDrop,
  onToggle,
  selectIds,
}: {
  group: IssueGroup;
  count: number;
  collapsed: boolean;
  aggregateRect: { left: number; width: number } | null;
  labelW: number;
  trackWidth: number;
  // When sub-grouped, issues live under the sub-headers, so the group header is
  // only a drop target while the group is collapsed and they are hidden.
  disabled: boolean;
  onDrop: (issueIds: number[]) => void;
  onToggle: () => void;
  selectIds: number[] | null;
}) {
  const t = useTranslations('workItems.timeline');
  const { setNodeRef, isOver } = useDroppable({
    id: `sec:${group.key}`,
    data: { onDrop },
    disabled,
  });
  const isDrop = isOver && !disabled;
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <div
      ref={setNodeRef}
      className={cn('group/column flex border-b bg-muted/40', isDrop && 'bg-accent/60')}
      style={{ height: GROUP_H }}
    >
      <div
        className={cn(
          'sticky start-0 z-10 flex shrink-0 items-center overflow-hidden border-e pe-2',
          isDrop ? 'bg-accent/60' : 'bg-muted/40',
        )}
        style={{ width: labelW }}
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              {...triggerProps}
              aria-label={collapsed ? t('expandGroup') : t('collapseGroup')}
              onClick={onToggle}
              className="flex min-w-0 flex-1 items-center gap-2 self-stretch ps-3 text-start text-sm font-medium"
            >
              <Chevron ref={ref} size={14} className="shrink-0" />
              <GroupDot group={group} />
              <span className="min-w-0 truncate">{group.name}</span>
              <span className="shrink-0 text-xs font-normal text-muted-foreground">{count}</span>
            </button>
          </TooltipTrigger>
          <TooltipContent>{collapsed ? t('expandGroup') : t('collapseGroup')}</TooltipContent>
        </Tooltip>
        {selectIds && <SelectAllToggle ids={selectIds} className="shrink-0" />}
      </div>
      <div className="relative" style={{ width: trackWidth }}>
        {collapsed && aggregateRect && (
          <div
            className="absolute top-1/2 flex h-4 -translate-y-1/2 cursor-default items-center overflow-hidden rounded px-1.5 text-[10px] text-white select-none"
            style={{
              insetInlineStart: aggregateRect.left,
              width: aggregateRect.width,
              backgroundColor: group.color ?? DEFAULT_COLOR,
            }}
          >
            <span className="truncate">{group.name}</span>
          </div>
        )}
      </div>
    </div>
  );
}
