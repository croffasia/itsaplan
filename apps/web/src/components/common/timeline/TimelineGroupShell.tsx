import type { ReactNode, Ref } from 'react';
import { TIMELINE_GROUP_H } from '@/utils/timelineTrack';
import { cn } from '@/lib/utils';
import type { TimelineTrack } from './TimelineBoard';

// A group header row: its label in the sticky label column on a solid fill, so a bar
// scrolled under it stays hidden, then a band across the track that `children` draw on.
export function TimelineGroupShell({
  track,
  label,
  children,
  height = TIMELINE_GROUP_H,
  rowRef,
  className,
  labelClassName,
}: {
  track: TimelineTrack;
  label: ReactNode;
  children?: ReactNode;
  height?: number;
  rowRef?: Ref<HTMLDivElement>;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <div
      ref={rowRef}
      className={cn('flex border-b border-divider bg-group-row', className)}
      style={{ height }}
    >
      <div
        className={cn(
          'sticky start-0 z-15 flex shrink-0 items-center overflow-hidden border-e border-divider bg-group-row',
          labelClassName,
        )}
        style={{ width: track.labelW }}
      >
        {label}
      </div>
      <div className="relative" style={{ width: track.trackWidth }}>
        {children}
      </div>
    </div>
  );
}
