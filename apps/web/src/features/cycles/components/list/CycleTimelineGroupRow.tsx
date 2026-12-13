'use client';

import { useTranslations } from 'next-intl';
import { colorDot } from '@/components/common/fields/colorDot';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { TimelineGroupShell } from '@/components/common/timeline/TimelineGroupShell';
import type { CycleGroup } from '../../utils/cycleGroups';

// A group header row on the timeline: the status and how many cycles it holds.
export default function CycleTimelineGroupRow({
  group,
  track,
}: {
  group: CycleGroup;
  track: TimelineTrack;
}) {
  const t = useTranslations('cycles');

  return (
    <TimelineGroupShell
      track={track}
      labelClassName="gap-2 px-3 text-sm font-medium"
      label={
        <>
          {colorDot(group.color)}
          <span className="truncate">{t(`status.${group.status}`)}</span>
          <span className="text-muted-foreground">{group.cycles.length}</span>
        </>
      }
    />
  );
}
