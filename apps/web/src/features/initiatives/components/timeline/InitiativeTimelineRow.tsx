import { useRouter } from 'next/navigation';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { TIMELINE_ROW_H } from '@/utils/timelineTrack';
import { cn } from '@/lib/utils';
import type { TimelineTrack } from '@/components/common/timeline/TimelineBoard';
import { TimelineRowShell } from '@/components/common/timeline/TimelineRowShell';
import { useInitiativeDrag, type InitiativeDragMode } from '../../hooks/useInitiativeDrag';
import { useInitiativeHref } from '../../hooks/useInitiativeHref';
import type { InitiativeTimelineField } from '../../utils/initiativesDisplay';
import { initiativeSpan } from '../../utils/initiativeTimeline';
import InitiativeTimelineBar from './InitiativeTimelineBar';
import InitiativeTimelineLabel from './InitiativeTimelineLabel';
import InitiativeTimelineNote from './InitiativeTimelineNote';

// One initiative on the timeline: its label, and on the day track its bar or mark, or for an
// initiative with no dates a track to draw them on. A late one gets a dashed tail from its
// target to today.
export default function InitiativeTimelineRow({
  initiative,
  track,
  home,
  fields,
  late,
}: {
  initiative: Initiative;
  track: TimelineTrack;
  home: boolean;
  fields: InitiativeTimelineField[];
  late: number;
}) {
  const router = useRouter();
  const href = useInitiativeHref(home)(initiative.id);
  const { preview, beginDrag } = useInitiativeDrag({
    dayW: track.dayW,
    onOpen: () => router.push(href),
  });
  const own = initiativeSpan(initiative);
  const span = preview ? { kind: 'range' as const, start: preview.start, end: preview.end } : own;
  let rect: { left: number; width: number } | null = null;
  if (span?.kind === 'range') rect = track.spanToRect(span.start, span.end);
  else if (span) rect = track.spanToRect(span.at, span.at);
  const canDraw = initiative.editable && !span;
  const barEnd = rect ? Math.min(track.trackWidth, rect.left + rect.width) : 0;
  const tail = !preview && late > 0 && rect && track.todayLeft > barEnd;
  const noteLeft = (tail ? track.todayLeft : barEnd) + 8;
  const begin = (e: React.PointerEvent, mode: InitiativeDragMode) =>
    beginDrag(e, initiative, mode, track.days[0]);

  return (
    <TimelineRowShell
      track={track}
      height={TIMELINE_ROW_H}
      className="hover:bg-accent/40"
      label={<InitiativeTimelineLabel initiative={initiative} href={href} fields={fields} />}
      trackClassName={cn(canDraw && 'cursor-crosshair')}
      onTrackPointerDown={canDraw ? (e) => begin(e, 'draw') : undefined}
    >
      {span && rect && (
        <InitiativeTimelineBar
          initiative={initiative}
          span={span}
          rect={rect}
          trackWidth={track.trackWidth}
          dayW={track.dayW}
          canEdit={initiative.editable}
          health={fields.includes('health')}
          onBeginDrag={begin}
          onOpen={() => router.push(href)}
        />
      )}
      {tail && (
        <div
          aria-hidden
          className="absolute top-1/2 h-0.5 -translate-y-1/2 bg-[repeating-linear-gradient(var(--to-inline-end),var(--destructive)_0_4px,transparent_4px_7px)]"
          style={{ insetInlineStart: barEnd, width: track.todayLeft - barEnd }}
        />
      )}
      <InitiativeTimelineNote
        initiative={initiative}
        span={own}
        preview={preview}
        late={late}
        health={fields.includes('health')}
        left={rect ? noteLeft : 0}
      />
    </TimelineRowShell>
  );
}
