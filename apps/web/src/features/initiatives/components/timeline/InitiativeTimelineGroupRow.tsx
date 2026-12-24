import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { TimelineGroupShell } from '@/components/common/timeline/TimelineGroupShell';
import { cn } from '@/lib/utils';
import InitiativeGroupToggle from '../shared/InitiativeGroupToggle';

// A group's header on the timeline. With `separate` it has no fill and opens a block of its own,
// the room above it part of its height.
export default function InitiativeTimelineGroupRow({
  grouping,
  group,
  separate,
  height,
  collapsed,
  onToggle,
  track,
}: {
  grouping: InitiativeGrouping;
  group: InitiativeGroup;
  separate: boolean;
  height: number;
  collapsed: boolean;
  onToggle: () => void;
  track: TimelineTrack;
}) {
  return (
    <TimelineGroupShell
      track={track}
      height={height}
      className={cn(separate && 'bg-background')}
      labelClassName={cn(separate && 'items-end border-e-transparent bg-background')}
      label={
        <InitiativeGroupToggle
          grouping={grouping}
          group={group}
          collapsed={collapsed}
          onToggle={onToggle}
          className="h-8 px-3"
        />
      }
    />
  );
}
