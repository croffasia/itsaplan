import { ClipboardClock } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { formatMinutes } from '@/utils/estimate';
import { cn } from '@/lib/utils';
import { Pill } from '@/components/common/fields/Pill';
import ReadOnlyPill from '@/components/common/fields/ReadOnlyPill';

export default function IssueTimeTracking({
  logged,
  estimate,
}: {
  logged: number;
  estimate: number | null;
}) {
  const t = useTranslations('issue.fields');
  const over = estimate != null && logged > estimate;

  return (
    <>
      <ReadOnlyPill>
        <Pill active>
          <ClipboardClock />
          <span className="truncate">{t('timeLoggedValue', { time: formatMinutes(logged) })}</span>
        </Pill>
      </ReadOnlyPill>
      {estimate != null && (
        <div className="flex flex-col gap-1.5 px-2.5 pt-0.5 pb-1.5">
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full', over ? 'bg-destructive' : 'bg-foreground/70')}
              style={{ width: `${over ? 100 : (logged / estimate) * 100}%` }}
            />
          </div>
          <span className={cn('text-xs text-muted-foreground', over && 'text-destructive')}>
            {over
              ? t('timeOverBy', { time: formatMinutes(logged - estimate) })
              : t('timeRemainingValue', { time: formatMinutes(estimate - logged) })}
          </span>
        </div>
      )}
    </>
  );
}
