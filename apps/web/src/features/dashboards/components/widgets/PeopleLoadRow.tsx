import { useFormatter, useTranslations } from 'next-intl';
import { isOver } from '@/utils/cycleReport';
import { formatMinutes } from '@/utils/estimate';
import { cn } from '@/lib/utils';
import Avatar from '@/components/common/Avatar';
import type { LoadMeasure, PersonLoad } from '../../utils/peopleLoad';

// One person of a load: a bar of what they hold, a mark at what they usually complete, and
// the two as figures. A load well past the usual is marked.
export default function PeopleLoadRow({
  name,
  image,
  unassigned,
  load,
  peak,
  measure,
}: {
  name: string;
  image: string | null | undefined;
  unassigned: boolean;
  load: PersonLoad;
  peak: number;
  measure: LoadMeasure;
}) {
  const t = useTranslations('dashboards.peopleLoad');
  const format = useFormatter();
  const value = (n: number) =>
    measure === 'minutes' ? formatMinutes(n) : format.number(n, { maximumFractionDigits: 1 });
  const over = isOver(load.held, load.usual);
  return (
    <div
      className="grid h-9 grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-3"
      title={load.usual == null ? undefined : t('usualTitle', { usual: value(load.usual) })}
    >
      <span
        className={cn(
          'flex min-w-0 items-center gap-2 text-sm',
          unassigned && 'text-muted-foreground',
        )}
      >
        {unassigned ? (
          <span className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground" />
        ) : (
          <Avatar name={name} image={image} />
        )}
        <span dir="auto" className="truncate">
          {name}
        </span>
      </span>
      <span className="relative block h-1.5 rounded-full bg-muted">
        <span
          className={cn('block h-full rounded-full', over ? 'bg-destructive' : 'bg-foreground/70')}
          style={{ width: `${(load.held / peak) * 100}%` }}
        />
        {load.usual != null && (
          <span
            className="absolute -top-[3px] h-3 w-0.5 rounded-full bg-foreground"
            style={{ insetInlineStart: `${(load.usual / peak) * 100}%` }}
          />
        )}
      </span>
      <span
        className={cn('text-xs tabular-nums', over ? 'text-destructive' : 'text-muted-foreground')}
      >
        {load.usual == null ? value(load.held) : `${value(load.held)} / ${value(load.usual)}`}
      </span>
    </div>
  );
}
