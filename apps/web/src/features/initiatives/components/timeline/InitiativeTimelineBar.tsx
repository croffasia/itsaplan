import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { formatShortDate, toDateStr } from '@/utils/dates';
import { HEALTH_META } from '@/utils/initiativeMeta';
import { progressPercent } from '@/utils/progress';
import { cn } from '@/lib/utils';
import type { InitiativeDragMode } from '../../hooks/useInitiativeDrag';
import type { InitiativeSpan } from '../../utils/initiativeTimeline';

type Rect = { left: number; width: number };

// An initiative on the day track: a bar from its start to its target, or a mark on its one
// date. The bar is clipped where it runs past the track. With edit rights a press moves it
// and its ends resize it; without them it opens on a click. With `health` on it takes the
// color of the initiative's health; otherwise, and before there is a health to judge, a
// global one is sky and a team's one gray. Its colors are mixed with the page background, not
// made transparent, so the day grid does not show through it.
export default function InitiativeTimelineBar({
  initiative,
  span,
  rect,
  trackWidth,
  dayW,
  canEdit,
  health,
  onBeginDrag,
  onOpen,
}: {
  initiative: Initiative;
  span: InitiativeSpan;
  rect: Rect;
  trackWidth: number;
  dayW: number;
  canEdit: boolean;
  health: boolean;
  onBeginDrag: (e: React.PointerEvent, mode: InitiativeDragMode) => void;
  onOpen: () => void;
}) {
  const t = useTranslations('initiatives');
  const global = initiative.teamId == null;
  let color: string | null = null;
  if (health && initiative.health) color = HEALTH_META[initiative.health].color;
  else if (global) color = 'var(--color-sky-500)';
  // The share of the color in the mix, or of the foreground for a gray one.
  const mix = (share: number, gray: number) =>
    `color-mix(in oklab, ${color ?? 'var(--foreground)'} ${color ? share : gray}%, var(--background))`;
  const press = canEdit
    ? { onPointerDown: (e: React.PointerEvent) => onBeginDrag(e, 'move') }
    : { onClick: onOpen };

  if (span.kind !== 'range') {
    const label = t(span.kind === 'target' ? 'dates.targetOn' : 'dates.startOn', {
      date: formatShortDate(toDateStr(span.at)),
    });
    return (
      <div
        {...press}
        title={label}
        className={cn(
          'absolute top-1/2 z-10 size-2.5 -translate-y-1/2 rotate-45 rounded-[2px]',
          canEdit ? 'cursor-grab' : 'cursor-pointer',
        )}
        style={{ insetInlineStart: rect.left + dayW / 2 - 5, backgroundColor: mix(100, 60) }}
      />
    );
  }

  const start = Math.max(0, rect.left);
  const end = Math.min(trackWidth, rect.left + rect.width);
  const clipStart = rect.left < 0;
  const clipEnd = rect.left + rect.width > trackWidth;
  const handle =
    'absolute top-0 h-full w-1.5 cursor-ew-resize bg-white/45 opacity-0 group-hover:opacity-100';

  return (
    <div
      {...press}
      title={`${formatShortDate(toDateStr(span.start))} – ${formatShortDate(toDateStr(span.end))}`}
      className={cn(
        'group absolute top-1/2 z-10 h-6 -translate-y-1/2 overflow-hidden rounded select-none',
        clipStart && 'rounded-s-none',
        clipEnd && 'rounded-e-none',
        canEdit ? 'cursor-grab' : 'cursor-pointer',
      )}
      style={{
        insetInlineStart: start,
        width: Math.max(0, end - start),
        backgroundColor: mix(15, 12),
      }}
    >
      <div
        className="absolute inset-y-0 start-0"
        style={{
          width: `${progressPercent(initiative.progress)}%`,
          backgroundColor: mix(100, 55),
        }}
      />
      {canEdit && !clipStart && (
        <span onPointerDown={(e) => onBeginDrag(e, 'start')} className={cn(handle, 'start-0')} />
      )}
      {canEdit && !clipEnd && (
        <span onPointerDown={(e) => onBeginDrag(e, 'end')} className={cn(handle, 'end-0')} />
      )}
    </div>
  );
}
