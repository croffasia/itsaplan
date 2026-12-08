'use client';

import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCost } from '@/features/agent-analytics/utils/format';
import BudgetBar from './BudgetBar';
import type { AgentBudgets } from './useAgentBudgets';

export default function BudgetRow({
  budget,
  editable,
  onLimit,
  onRemove,
}: {
  budget: AgentBudgets['budgets'][number];
  editable: boolean;
  onLimit: (value: number) => void;
  onRemove: () => void;
}) {
  const tz = useTranslations('zuna.agentBudgets');
  return (
    <div className="grid grid-cols-[minmax(10rem,16rem)_minmax(8rem,1fr)_auto] items-center gap-4 border-b py-2.5">
      <div className="min-w-0">
        <p dir="auto" className="truncate text-sm">
          {budget.name || tz('deleted')}
        </p>
        <p className="text-xs text-muted-foreground">{tz(`scope.${budget.scope}`)}</p>
      </div>
      <BudgetBar spent={budget.spentUsd} limit={budget.limitUsd} />
      <div className="flex items-center gap-2">
        <span className="text-sm tabular-nums">{formatCost(budget.spentUsd)} /</span>
        {editable ? (
          <>
            <Input
              type="number"
              min={0}
              step="0.01"
              aria-label={tz('limit')}
              className="h-8 w-24"
              value={budget.limitUsd}
              onChange={(e) => onLimit(Number(e.target.value))}
            />
            <Button variant="ghost" size="icon" aria-label={tz('remove')} onClick={onRemove}>
              <Trash2 />
            </Button>
          </>
        ) : (
          <span className="text-sm tabular-nums">{formatCost(budget.limitUsd)}</span>
        )}
      </div>
    </div>
  );
}
