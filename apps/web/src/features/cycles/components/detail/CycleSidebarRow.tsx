import type { ReactNode } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import type { CycleFigure } from '@/hooks/useCycleWorkload';
import CycleFigureList from '@/components/common/cycle-report/CycleFigureList';
import CycleFigureTooltip from '@/components/common/cycle-report/CycleFigureTooltip';
import ProgressRing from '@/components/common/ProgressRing';

// One person or label of the cycle sidebar: its name, the share of its issues done of
// how many it has, and for a person their figures under the name. `active` marks the
// row the board is filtered to.
export default function CycleSidebarRow({
  icon,
  name,
  completed,
  total,
  figures = [],
  muted,
  active,
  onSelect,
}: {
  icon: ReactNode;
  name: string;
  completed: number;
  total: number;
  figures?: CycleFigure[];
  muted?: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const t = useTranslations('cycles.report');
  const format = useFormatter();
  const share = total > 0 ? completed / total : 0;

  return (
    <CycleFigureTooltip figures={figures}>
      <button
        type="button"
        aria-pressed={active}
        onClick={onSelect}
        className={cn(
          'flex w-full items-center gap-3 border-b px-2 py-2 text-start text-sm last:border-b-0 hover:bg-accent/40',
          active && 'bg-accent',
        )}
      >
        <span className="flex size-5 shrink-0 items-center justify-center">{icon}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span dir="auto" className={cn('truncate', muted && 'text-muted-foreground')}>
            {name}
          </span>
          {figures.length > 0 && <CycleFigureList figures={figures} />}
        </span>
        <ProgressRing percent={share * 100} />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {t('shareOf', { share: format.number(share, { style: 'percent' }), total })}
        </span>
      </button>
    </CycleFigureTooltip>
  );
}
