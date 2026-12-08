'use client';

import { useTranslations } from 'next-intl';
import { formatCost } from '@/features/agent-analytics/utils/format';
import BudgetBar from './BudgetBar';
import type { AgentBudgets } from './useAgentBudgets';

export default function BudgetFigures({ workspace }: { workspace: AgentBudgets['workspace'] }) {
  const t = useTranslations('sections.previews.agentBudgets');
  const tz = useTranslations('zuna.agentBudgets');
  const limit = workspace.limitUsd;
  const figures = [
    { key: 'spent', value: formatCost(workspace.spentUsd) },
    { key: 'limit', value: limit == null ? tz('noLimit') : formatCost(limit) },
    {
      key: 'left',
      value: limit == null ? '—' : formatCost(Math.max(limit - workspace.spentUsd, 0)),
    },
    { key: 'forecast', value: formatCost(workspace.forecastUsd) },
  ] as const;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(12rem,1fr))] gap-6">
        {figures.map((figure) => (
          <div key={figure.key} className="flex flex-col gap-1">
            <span className="text-xs text-muted-foreground">{t(`figures.${figure.key}`)}</span>
            <span className="text-3xl font-semibold tabular-nums">{figure.value}</span>
          </div>
        ))}
      </div>
      {limit != null && <BudgetBar spent={workspace.spentUsd} limit={limit} />}
    </div>
  );
}
