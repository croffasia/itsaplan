import { Fragment, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAccountPreferencesQuery } from '@/services/preferences.service';
import { getIntlLocale, hourOptions } from '@/utils/dates';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'home:clock-zone';
type ClockZone = 'own' | 'utc';

// The time beside the greeting, in the user's zone or in UTC, as last picked in this browser. On
// a narrow page it continues the line of the date.
export default function HomeClock() {
  const t = useTranslations('account.preferences');
  const own =
    useAccountPreferencesQuery().data?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [zone, setZone] = useState<ClockZone>('own');
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === 'utc') setZone('utc');
    } catch {
      // Storage unavailable: the clock shows the user's zone.
    }
  }, []);

  useEffect(() => {
    let timer: number;
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          setNow(new Date());
          schedule();
        },
        60_000 - (Date.now() % 60_000),
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, []);

  function pick(next: ClockZone) {
    setZone(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The pick still applies until the page is left.
    }
  }

  return (
    <div className="flex items-baseline gap-2 @min-[40rem]:col-start-2 @min-[40rem]:row-span-2 @min-[40rem]:row-start-1 @min-[40rem]:flex-col @min-[40rem]:items-end @min-[40rem]:gap-1 @min-[40rem]:self-center">
      <span
        dir="ltr"
        className="text-sm font-medium tabular-nums @min-[40rem]:text-2xl @min-[40rem]:font-semibold @min-[40rem]:tracking-tight"
      >
        {now.toLocaleTimeString(getIntlLocale(), {
          ...hourOptions(),
          minute: '2-digit',
          timeZone: zone === 'utc' ? 'UTC' : own,
        })}
      </span>
      {own !== 'UTC' && (
        <div role="group" aria-label={t('timezone')} className="flex items-center gap-1.5 text-xs">
          {(['own', 'utc'] as const).map((value, index) => (
            <Fragment key={value}>
              {index > 0 && (
                <span aria-hidden className="text-subtle-foreground">
                  ·
                </span>
              )}
              <button
                type="button"
                aria-pressed={zone === value}
                onClick={() => pick(value)}
                className={cn(
                  'relative transition-colors after:absolute after:-inset-x-1 after:-inset-y-3 @min-[40rem]:after:hidden',
                  zone === value
                    ? 'font-medium text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {value === 'utc' ? 'UTC' : own.split('/').pop()!.replace(/_/g, ' ')}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
