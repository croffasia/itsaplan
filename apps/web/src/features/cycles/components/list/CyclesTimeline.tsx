import { useRouter } from 'next/navigation';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { cyclePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePermissions } from '@/hooks/usePermissions';
import { TimelineBoard, type TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { useCycleDrag } from '../../hooks/useCycleDrag';
import {
  buildCycleTimeline,
  CYCLE_DAY_W,
  cycleLabelWidthKey,
  cycleRowHeight,
  cycleRowKey,
  type CycleTimelineItem,
} from '../../utils/cycleTimeline';
import CycleTimelineGroupRow from './CycleTimelineGroupRow';
import CycleTimelineRow from './CycleTimelineRow';

// The project's cycles on a day track, in the same groups as the table. Dragging a
// bar rewrites the cycle's dates.
export default function CyclesTimeline({
  cycles,
  finished,
  projectKey,
}: {
  cycles: Cycle[];
  // Not drawn, but a drag is clamped off them too.
  finished: Cycle[];
  projectKey: string;
}) {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { can } = usePermissions();
  const openCycle = (id: number) => router.push(cyclePath(ws, projectKey, id));
  const canEdit = can('cycles', 'edit');
  const { rows, range } = buildCycleTimeline(cycles);
  const { preview, beginDrag } = useCycleDrag({
    projectKey,
    cycles: [...cycles, ...finished],
    dayW: CYCLE_DAY_W,
    onOpen: openCycle,
  });

  function renderRow(row: CycleTimelineItem, track: TimelineTrack) {
    if (row.kind === 'group') return <CycleTimelineGroupRow group={row.group} track={track} />;
    const shown = preview?.cycleId === row.cycle.id ? preview : row.span;
    return (
      <CycleTimelineRow
        cycle={row.cycle}
        projectKey={projectKey}
        rect={track.spanToRect(shown.start, shown.end)}
        track={track}
        canEdit={canEdit}
        onBeginDrag={beginDrag}
        onOpen={openCycle}
      />
    );
  }

  return (
    <TimelineBoard
      rows={rows}
      rowKey={cycleRowKey}
      rowHeight={cycleRowHeight}
      renderRow={renderRow}
      range={range}
      dayW={CYCLE_DAY_W}
      labelWidthKey={cycleLabelWidthKey(projectKey)}
    />
  );
}
