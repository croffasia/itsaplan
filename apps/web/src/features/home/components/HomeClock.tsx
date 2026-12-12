import { Fragment, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useAccountPreferencesQuery } from '@/services/preferences.service';
import { getIntlLocale, hourOptions } from '@/utils/dates';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'home:clock-zone';
type ClockZone = 'own' | 'utc';

// The time beside the greeting, in the user's zone or in UTC, as last picked in this browser.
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
    <div className="flex flex-col items-end gap-1">
      <span dir="ltr" className="text-2xl font-semibold tracking-tight tabular-nums">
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
                <span aria-hidden className="text-muted-foreground/50">
                  ·
                </span>
              )}
              <button
                type="button"
                aria-pressed={zone === value}
                onClick={() => pick(value)}
                className={cn(
                  'transition-colors',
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
