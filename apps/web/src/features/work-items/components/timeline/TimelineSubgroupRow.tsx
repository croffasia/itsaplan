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
import { isOverSection } from '../../utils/dnd';
import { SUBGROUP_H } from '../../utils/timeline';

// A sub-group header row (only present when sub-grouped). A row dropped onto it
// is appended to the sub-section, which reassigns both grouping fields.
export function TimelineSubgroupRow({
  sub,
  groupKey,
  gap,
  count,
  collapsed,
  aggregateRect,
  track,
  section,
  onDrop,
  onToggle,
}: {
  sub: IssueGroup;
  groupKey: string;
  gap: number;
  count: number;
  collapsed: boolean;
  aggregateRect: { left: number; width: number } | null;
  track: TimelineTrack;
  section: string | null;
  onDrop: (issueIds: number[]) => void;
  onToggle: () => void;
}) {
  const t = useTranslations('workItems.timeline');
  const { setNodeRef, isOver, over } = useDroppable({
    id: `sec:${groupKey}`,
    data: { onDrop, section },
  });
  const isDrop = isOver || isOverSection(over, section);
  const { ref, triggerProps } = useIconHover();
  const separate = gap > 0;
  const Chevron = collapsed ? ChevronRightIcon : ChevronDownIcon;
  return (
    <div className="bg-background" style={{ paddingTop: gap }}>
      <TimelineGroupShell
        track={track}
        height={SUBGROUP_H}
        rowRef={setNodeRef}
        className={cn('bg-background', isDrop && 'bg-accent/60')}
        labelClassName={cn(
          isDrop ? 'bg-accent' : 'bg-background',
          separate && 'border-e-transparent',
        )}
        label={
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                {...triggerProps}
                aria-label={collapsed ? t('expandGroup') : t('collapseGroup')}
                onClick={onToggle}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-2 self-stretch ps-7 pe-3 text-start font-medium',
                  separate ? 'text-sm text-foreground' : 'text-xs text-muted-foreground',
                  count === 0 && 'text-subtle-foreground',
                )}
              >
                <Chevron ref={ref} size={12} className="shrink-0 text-subtle-foreground" />
                <GroupDot group={sub} />
                <span className="min-w-0 truncate">{sub.name}</span>
                <span className="shrink-0 text-xs font-normal text-subtle-foreground">{count}</span>
              </button>
            </TooltipTrigger>
            <TooltipContent>{collapsed ? t('expandGroup') : t('collapseGroup')}</TooltipContent>
          </Tooltip>
        }
      >
        {collapsed && aggregateRect && (
          <div
            className="absolute top-1/2 flex h-3.5 -translate-y-1/2 cursor-default items-center overflow-hidden rounded px-1.5 text-[10px] text-white select-none"
            style={{
              insetInlineStart: aggregateRect.left,
              width: aggregateRect.width,
              backgroundColor: sub.color ?? DEFAULT_COLOR,
            }}
          >
            <span className="truncate">{sub.name}</span>
          </div>
        )}
      </TimelineGroupShell>
    </div>
  );
}
