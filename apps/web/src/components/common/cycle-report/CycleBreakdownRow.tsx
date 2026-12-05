import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { CycleFigure } from '@/hooks/useCycleWorkload';
import ProgressBar from '@/components/common/ProgressBar';
import CycleFigureList from './CycleFigureList';
import CycleFigureTooltip from './CycleFigureTooltip';

// One person or label of the breakdown: how much of theirs is done and, for a person,
// their figures under it; a label takes one line. `muted` sets apart the row of the
// issues nobody is assigned to. A click shows their issues on the Issues tab; the pointer
// over a row with a marked figure shows why it is marked.
export default function CycleBreakdownRow({
  icon,
  name,
  completed,
  total,
  figures,
  muted,
  onSelect,
}: {
  icon: ReactNode;
  name: string;
  completed: number;
  total: number;
  figures?: CycleFigure[];
  muted?: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('cycles.report');
  const progress = { completed, canceled: 0, total };
  const label = (
    <span
      className={cn('flex min-w-0 items-center gap-2 text-sm', muted && 'text-muted-foreground')}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
      <span dir="auto" className="truncate">
        {name}
      </span>
    </span>
  );

  if (!figures) {
    return (
      <button
        type="button"
        title={t('showIssues')}
        onClick={onSelect}
        className="grid h-9 w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3 rounded-md px-2 text-start hover:bg-accent/40"
      >
        {label}
        <ProgressBar progress={progress} wide />
      </button>
    );
  }

  const marked = figures.some((figure) => figure.over.length > 0);
  return (
    <CycleFigureTooltip figures={figures}>
      <button
        type="button"
        title={marked ? undefined : t('showIssues')}
        onClick={onSelect}
        className="flex w-full flex-col gap-1.5 rounded-md px-2 py-2 text-start hover:bg-accent/40"
      >
        {label}
        <span className="flex w-full flex-col gap-1.5 ps-7">
          <ProgressBar progress={progress} wide />
          {figures.length > 0 && <CycleFigureList figures={figures} />}
        </span>
      </button>
    </CycleFigureTooltip>
  );
}
