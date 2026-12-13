'use client';

import { useTranslations } from 'next-intl';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useCycleCapacityQuery } from '@/services/cycles.service';
import useCyclePerson from '@/hooks/useCyclePerson';
import Avatar from '@/components/common/Avatar';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import useCapacityFormat from '../../hooks/useCapacityFormat';
import CycleCapacityBar from './CycleCapacityBar';
import CycleCapacityPerson from './CycleCapacityPerson';

// What the cycle holds against what the cycles before it finished on average, in the
// project's unit; it opens the same per person. Shown until the cycle finishes, once
// there is something to show.
export default function CycleCapacity({
  project,
  cycle,
}: {
  project: ProjectDetail;
  cycle: Cycle;
}) {
  const t = useTranslations('cycles.capacity');
  const { data } = useCycleCapacityQuery(cycle.id);
  const { unit, amount, text } = useCapacityFormat(project);
  const person = useCyclePerson(project);
  if (!data || (data.planned.issues === 0 && data.usual == null)) return null;

  const planned = amount(data.planned);
  const usual = data.usual ? amount(data.usual) : null;
  const images = new Map(project.assignees.map((a) => [a.userId, a.image]));
  const people = data.people
    .map((row) => ({
      ...row,
      value: amount(row.planned),
      usual: row.usual ? amount(row.usual) : null,
    }))
    .sort((a, b) => Number(a.userId === null) - Number(b.userId === null) || b.value - a.value);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 gap-2 px-2 text-xs font-normal"
          title={t('label')}
        >
          <CycleCapacityBar value={planned} usual={usual} className="w-24" />
          <span dir="ltr" className="tabular-nums">
            {usual == null ? text(planned) : `${text(planned)} / ~${text(usual)}`}
          </span>
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="flex w-90 max-w-[calc(100vw-2rem)] flex-col gap-1 p-3 text-sm"
      >
        <div className="flex items-baseline justify-between gap-2 px-2 pt-1 pb-2">
          <span>
            <span className="font-semibold">{t('label')}</span>
            <span className="text-xs text-muted-foreground"> · {t(`unit.${unit}`)}</span>
          </span>
          {usual != null && planned > usual && (
            <span className="text-xs text-warning">
              {t('over', { amount: text(planned - usual) })}
            </span>
          )}
        </div>
        {people.map((row) => {
          const name = person(row.userId);
          return (
            <CycleCapacityPerson
              key={row.userId ?? ''}
              icon={
                row.userId ? (
                  <Avatar name={name} image={images.get(row.userId)} />
                ) : (
                  <span className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground" />
                )
              }
              name={name}
              value={row.value}
              usual={row.usual}
              text={text}
              muted={row.userId === null}
            />
          );
        })}
        <p className="px-2 pt-1 text-xs text-muted-foreground">
          {data.cycles === 0 ? t('noUsual') : t('usualNote', { count: data.cycles })}
        </p>
      </PopoverContent>
    </Popover>
  );
}
