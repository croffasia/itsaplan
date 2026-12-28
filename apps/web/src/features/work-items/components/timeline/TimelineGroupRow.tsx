import { useIconHover } from '@animateicons/react';
import { ChevronDownIcon } from '@animateicons/react/lucide/chevron-down-icon';
import { ChevronRightIcon } from '@animateicons/react/lucide/chevron-right-icon';
import { useDroppable } from '@dnd-kit/core';
import { useTranslations } from 'next-intl';
import { DEFAULT_COLOR, type IssueGroup } from '@/utils/project';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { TimelineGroupShell } from '@/components/common/timeline/TimelineGroupShell';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { GroupDot } from '../shared/GroupDot';
import { SelectAllToggle } from '../shared/SelectAllToggle';
import { isOverSection } from '../../utils/dnd';

// A group header row. A row dropped onto it is appended to the group, which
// reassigns the selected grouping field. `selectIds` are the group's issues for its
// select-all toggle, null in a read-only share.
export function TimelineGroupRow({
  group,
  count,
  collapsed,
  aggregateRect,
  track,
  disabled,
  section,
  onDrop,
  onToggle,
  selectIds,
}: {
  group: IssueGroup;
  count: number;
  collapsed: boolean;
  aggregateRect: { left: number; width: number } | null;
  track: TimelineTrack;
  // When sub-grouped, issues live under the sub-headers, so the group header is
  // only a drop target while the group is collapsed and they are hidden.
  disabled: boolean;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  onToggle: () => void;
  selectIds: number[] | null;
}) {
  const t = useTranslations('workItems.timeline');
  const { setNodeRef, isOver, over } = useDroppable({
    id: `sec:${group.key}`,
    data: { onDrop, section },
    disabled,
  });
  const isDrop = (isOver && !disabled) || isOverSection(over, section);
  const empty = count === 0;
  const { ref, triggerProps } = useIconHover();
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <TimelineGroupShell
      track={track}
      rowRef={setNodeRef}
      className={cn('group/column', empty && 'bg-background', isDrop && 'bg-accent/60')}
      labelClassName={cn('pe-2', empty && 'bg-background', isDrop && 'bg-accent')}
      label={
        <>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                {...triggerProps}
                aria-label={collapsed ? t('expandGroup') : t('collapseGroup')}
                onClick={onToggle}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-2 self-stretch ps-3 text-start text-sm font-medium',
                  empty && 'text-subtle-foreground',
                )}
              >
                <Chevron ref={ref} size={14} className="shrink-0" />
                <GroupDot group={group} />
                <span className="min-w-0 truncate">{group.name}</span>
                <span className="shrink-0 text-xs font-normal text-subtle-foreground">{count}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>{collapsed ? t('expandGroup') : t('collapseGroup')}</TooltipContent>
          </Tooltip>
          {selectIds && <SelectAllToggle ids={selectIds} className="shrink-0" />}
        </>
      }
    >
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
    </TimelineGroupShell>
  );
}
