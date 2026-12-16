import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { formatShortDate, toDateStr } from '@/utils/dates';
import { cn } from '@/lib/utils';
import type { InitiativePreview } from '../../hooks/useInitiativeDrag';
import type { InitiativeSpan } from '../../utils/initiativeTimeline';

// What reads after an initiative on the track: the dates a drag would set, how late it is,
// the target of an initiative with that one date, or, when `health` is on, a health that
// needs attention.
export default function InitiativeTimelineNote({
  initiative,
  span,
  preview,
  late,
  health,
  left,
}: {
  initiative: Initiative;
  span: InitiativeSpan | null;
  preview: InitiativePreview | null;
  late: number;
  health: boolean;
  left: number;
}) {
  const t = useTranslations('initiatives');
  let text: string | null = null;
  if (preview) {
    text = `${formatShortDate(toDateStr(preview.start))} – ${formatShortDate(toDateStr(preview.end))}`;
  } else if (late > 0) {
    text = t('dates.late', { days: late });
  } else if (span && span.kind !== 'range') {
    text = formatShortDate(toDateStr(span.at));
  } else if (health && (initiative.health === 'at_risk' || initiative.health === 'off_track')) {
    text = t(`health.${initiative.health}`);
  }
  if (!text) return null;

  return (
    <div
      className={cn(
        'pointer-events-none absolute top-1/2 z-10 -translate-y-1/2 text-xs whitespace-nowrap text-muted-foreground',
        !preview && late > 0 && 'text-destructive',
      )}
      style={{ insetInlineStart: left }}
    >
      {text}
    </div>
  );
}
