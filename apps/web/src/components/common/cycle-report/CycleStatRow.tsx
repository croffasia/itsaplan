import { cn } from '@/lib/utils';

export interface CycleStat {
  key: string;
  label: string;
  value: string;
  note?: string;
  // The same figure in story points, on a line under it.
  points?: string;
  // An exception the reader should notice, in amber.
  warn?: boolean;
}

// A full-width row of figures. `inset` is the side padding of a figure, to line it up
// with the page under it. `small` draws it as a panel of smaller figures inside a
// section.
export default function CycleStatRow({
  stats,
  inset,
  small,
}: {
  stats: CycleStat[];
  inset: string;
  small?: boolean;
}) {
  return (
    <div className={cn('overflow-hidden', small ? 'rounded-lg bg-muted/40' : 'border-b')}>
      <div className="-ms-px -mt-px flex flex-wrap">
        {stats.map((stat) => (
          <div
            key={stat.key}
            className={cn(
              'flex-1 border-s border-t',
              small ? 'min-w-40 py-2.5' : 'min-w-44 py-5',
              inset,
            )}
          >
            <p className="text-xs text-muted-foreground">{stat.label}</p>
            <p className={cn('flex flex-wrap items-baseline gap-x-2', small ? 'mt-0.5' : 'mt-1')}>
              <span
                className={cn(
                  '[font-feature-settings:normal] font-semibold tabular-nums',
                  small ? 'text-base' : 'text-2xl',
                  stat.warn && 'text-warning',
                )}
              >
                {stat.value}
              </span>
              {stat.note && <span className="text-[13px] text-muted-foreground">{stat.note}</span>}
            </p>
            {stat.points && (
              <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{stat.points}</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
