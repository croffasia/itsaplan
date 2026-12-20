import { useTranslations } from 'next-intl';
import type { Initiative } from '@/lib/api/endpoints/initiatives';
import { formatShortDate } from '@/utils/dates';
import { cn } from '@/lib/utils';

// An initiative's dates as one span, its target marked when it has passed with work open.
export default function InitiativeDates({
  initiative,
  late,
}: {
  initiative: Initiative;
  late: boolean;
}) {
  const t = useTranslations('initiatives');
  const { startDate, targetDate } = initiative;
  if (!startDate && !targetDate) return <span className="text-faint-foreground">—</span>;
  const target = targetDate && (
    <span className={cn(late && 'font-medium text-destructive-text')}>
      {formatShortDate(targetDate)}
    </span>
  );
  if (!startDate) return <span>{target}</span>;
  if (!targetDate) return <span>{t('dates.from', { date: formatShortDate(startDate) })}</span>;
  return (
    <span>
      {formatShortDate(startDate)} – {target}
    </span>
  );
}
