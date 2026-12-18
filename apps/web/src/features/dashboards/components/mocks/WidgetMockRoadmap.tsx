import { useFormatter } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { HEALTH_META } from '@/utils/initiativeMeta';

const COLUMNS = 'grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-3 px-2';
const MONTHS = 6;

// Each initiative: the width of its title, where its bar starts and ends as a share of the
// months shown, how much of it is done, and its health.
const INITIATIVES = [
  { title: '70%', start: 0.02, end: 0.38, done: 0.8, health: 'on_track' },
  { title: '55%', start: 0.1, end: 0.62, done: 0.45, health: 'on_track' },
  { title: '85%', start: 0.05, end: 0.3, done: 0.6, health: 'at_risk' },
  { title: '60%', start: 0.3, end: 0.84, done: 0.15, health: 'on_track' },
  { title: '75%', start: 0.18, end: 0.5, done: 0.25, health: 'off_track' },
  { title: '50%', start: 0.55, end: 0.98, done: 0, health: 'on_track' },
  { title: '65%', start: 0.4, end: 0.7, done: 0.1, health: 'at_risk' },
] as const;

// The roadmap widget with sample initiatives over the six months from last month, today marked.
export default function WidgetMockRoadmap() {
  const format = useFormatter();
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  // Mid-month in UTC, so the month's name is the same in every zone.
  const months = Array.from(
    { length: MONTHS },
    (_, i) => new Date(Date.UTC(year, month - 1 + i, 15)),
  );
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const today = (1 + (now.getDate() - 1) / daysInMonth) / MONTHS;
  return (
    <div className="flex min-h-0 flex-col gap-1">
      <div className={COLUMNS}>
        <span />
        <div className="flex text-xs text-muted-foreground">
          {months.map((one, i) => (
            <span key={one.getTime()} className="min-w-0 flex-1 truncate border-s ps-1.5">
              {format.dateTime(one, {
                month: 'short',
                timeZone: 'UTC',
                ...(i === 0 || one.getUTCMonth() === 0 ? { year: 'numeric' } : {}),
              })}
            </span>
          ))}
        </div>
      </div>
      <div className="relative flex flex-col">
        <div className={`pointer-events-none absolute inset-y-0 w-full ${COLUMNS}`}>
          <span />
          <span className="relative">
            <span
              className="absolute inset-y-0 w-px bg-destructive/60"
              style={{ insetInlineStart: `${today * 100}%` }}
            />
          </span>
        </div>
        {INITIATIVES.map((initiative) => {
          const color = HEALTH_META[initiative.health].color;
          return (
            <div key={initiative.title} className={`${COLUMNS} h-8 items-center`}>
              <Skeleton className="h-3" style={{ width: initiative.title }} />
              <span className="relative h-3">
                <span
                  className="absolute inset-y-0 overflow-hidden rounded-sm"
                  style={{
                    insetInlineStart: `${initiative.start * 100}%`,
                    width: `${(initiative.end - initiative.start) * 100}%`,
                    backgroundColor: `color-mix(in oklab, ${color} 30%, transparent)`,
                  }}
                >
                  <span
                    className="block h-full"
                    style={{ width: `${initiative.done * 100}%`, backgroundColor: color }}
                  />
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
