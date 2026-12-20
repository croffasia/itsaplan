'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePlannedCyclesQuery } from '@/services/cycles.service';
import { TIMELINE_ROW_H } from '@/utils/timelineTrack';
import { EmptyState } from '@/components/common/page/EmptyState';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { TimelineBoard } from '@/components/common/timeline/TimelineBoard';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';
import { useCompletedCycles } from '../../hooks/useCompletedCycles';
import { useCycleDrag } from '../../hooks/useCycleDrag';
import { useCycleRights } from '../../hooks/useCycleRights';
import { cycleHref } from '../../utils/cycleHref';
import { isOwnedCycle, ownerPath } from '../../utils/cycleOwner';
import { buildCycleLanes, CYCLE_DAY_W, cycleLabelWidthKey } from '../../utils/cycleTimeline';
import CyclePath from '../CyclePath';
import CycleTimelineBar from './CycleTimelineBar';

// The cycles under Home on a day track, one lane per owner: each project with its own cycles
// and each team with team cycles, a team before its projects, by name. It draws every cycle
// not finished and the latest finished ones. Dragging a bar rewrites the cycle's dates when
// the reader may edit it. `place` keys what the browser remembers.
export default function CyclesTimeline({
  source,
  place,
}: {
  source: { workspaceId: number; projectIds: number[] | null };
  place: string;
}) {
  const t = useTranslations('cycles');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const rights = useCycleRights();
  const planned = usePlannedCyclesQuery(source);
  const completed = useCompletedCycles(source);
  const all: Cycle[] = [...(planned.data ?? []), ...completed.items];
  const { lanes, range } = buildCycleLanes(all, (cycle) =>
    isOwnedCycle(cycle) ? ownerPath(cycle) : [],
  );
  const open = (cycle: Cycle) => router.push(cycleHref(ws, source, cycle));
  const { preview, beginDrag } = useCycleDrag({
    cycles: all,
    dayW: CYCLE_DAY_W,
    onOpen: (id) => {
      const cycle = all.find((c) => c.id === id);
      if (cycle) open(cycle);
    },
  });

  if (planned.isLoading || completed.isLoading) {
    return <ListSkeleton className="px-(--page-x) py-6" rowClassName="h-12" />;
  }
  if (lanes.length === 0) {
    return <EmptyState title={t('emptyTitle')} description={t('emptyDescription')} />;
  }

  return (
    <TimelineBoard
      rows={lanes}
      rowKey={(lane) => lane.key}
      rowHeight={(lane) => lane.lines * TIMELINE_ROW_H}
      renderRow={(lane, track) => (
        <TimelineRowShell
          track={track}
          height={lane.lines * TIMELINE_ROW_H}
          labelClassName="items-center px-3"
          label={
            <CyclePath parts={lane.path.slice(0, -1)}>
              <span dir="auto" className="max-w-full min-w-0 shrink-0 truncate text-sm">
                {lane.path.at(-1)}
              </span>
            </CyclePath>
          }
        >
          {lane.cycles.map(({ cycle, span, line }) => {
            const shown = preview?.cycleId === cycle.id ? preview : span;
            return (
              <CycleTimelineBar
                key={cycle.id}
                cycle={cycle}
                rect={track.spanToRect(shown.start, shown.end)}
                top={(line + 0.5) * TIMELINE_ROW_H}
                canEdit={rights(cycle).canEdit}
                onBeginDrag={beginDrag}
                onOpen={() => open(cycle)}
              />
            );
          })}
        </TimelineRowShell>
      )}
      range={range}
      dayW={CYCLE_DAY_W}
      labelWidthKey={cycleLabelWidthKey(place)}
      className="mt-3 border-t"
    />
  );
}
