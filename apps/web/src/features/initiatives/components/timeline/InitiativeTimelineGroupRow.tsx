import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { TimelineGroupShell } from '@/components/common/timeline/TimelineGroupShell';
import InitiativeGroupLabel from '../shared/InitiativeGroupLabel';

// A group's header on the timeline: its name and how many initiatives it holds.
export default function InitiativeTimelineGroupRow({
  grouping,
  group,
  track,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
  track: TimelineTrack;
}) {
  return (
    <TimelineGroupShell
      track={track}
      labelClassName="gap-2 px-3 text-sm font-medium"
      label={
        <>
          <InitiativeGroupLabel grouping={grouping} group={group} />
          <span className="font-normal text-subtle-foreground tabular-nums">{group.total}</span>
        </>
      }
    />
  );
}
