import type { CSSProperties, ReactNode, Ref } from 'react';
import { cn } from '@/lib/utils';
import type { TimelineTrack } from './TimelineBoard';

// A timeline row: its label in the sticky label column, then the day grid with today's
// line, which `children` draw on. `onTrackPointerDown` takes a press on the empty grid.
export function TimelineRowShell({
  track,
  height,
  label,
  children,
  rowRef,
  className,
  style,
  labelClassName,
  trackClassName,
  onTrackPointerDown,
}: {
  track: TimelineTrack;
  height: number;
  label: ReactNode;
  children?: ReactNode;
  rowRef?: Ref<HTMLDivElement>;
  className?: string;
  style?: CSSProperties;
  labelClassName?: string;
  trackClassName?: string;
  onTrackPointerDown?: (e: React.PointerEvent) => void;
}) {
  return (
    <div
      ref={rowRef}
      className={cn('flex border-b border-divider', className)}
      style={{ height, ...style }}
    >
      <div
        className={cn(
          'sticky start-0 z-15 flex shrink-0 overflow-hidden border-e border-divider bg-background',
          labelClassName,
        )}
        style={{ width: track.labelW }}
      >
        {label}
      </div>
      <div
        onPointerDown={onTrackPointerDown}
        className={cn('relative', trackClassName)}
        style={{ width: track.trackWidth, ...track.dayLines }}
      >
        <div
          className="absolute top-0 bottom-0 z-0 w-px bg-primary/40"
          style={{ insetInlineStart: track.todayLeft }}
        />
        {children}
      </div>
    </div>
  );
}
