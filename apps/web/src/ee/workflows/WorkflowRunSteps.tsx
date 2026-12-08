'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { formatCost, formatCount } from '@/features/agent-analytics/utils/format';
import { cn } from '@/lib/utils';
import WorkflowStepStatus from './WorkflowStepStatus';
import { tookMs } from './workflowFormat';
import type { WorkflowRunDetail } from './useWorkflows';

// The open run: what it spent so far and each step it reached, in order.
export default function WorkflowRunSteps({
  run,
  openStepId,
  onOpenStep,
  canStop,
  onStop,
}: {
  run: WorkflowRunDetail;
  openStepId: number | null;
  onOpenStep: (id: number) => void;
  canStop: boolean;
  onStop: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  const tp = useTranslations('sections.previews.workflows');
  const tokens = run.steps.reduce((sum, s) => sum + s.inputTokens + s.outputTokens, 0);
  const costs = run.steps.filter((s) => s.cost != null);
  const cost = costs.length ? costs.reduce((sum, s) => sum + s.cost!, 0) : null;
  const facts = [
    [tp('costSoFar'), formatCost(cost)],
    [tp('tokensSoFar'), formatCount(tokens)],
    [tp('agentRuns'), String(run.steps.filter((s) => s.agentRunId != null).length)],
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4 overflow-y-auto px-4 pt-3 pb-4">
      <div className="flex items-center gap-2">
        <WorkflowStepStatus status={run.status} />
        <p className="me-auto text-sm font-medium">
          #{run.id} · {t(`status.${run.status}`)}
        </p>
        {canStop && run.status === 'running' && (
          <Button size="sm" variant="outline" onClick={onStop}>
            {t('stop')}
          </Button>
        )}
      </div>
      {run.error && <p className="text-xs text-destructive">{run.error}</p>}
      <dl className="grid grid-cols-3 gap-4 rounded-lg bg-muted/50 px-4 py-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="truncate text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 text-sm font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-1.5">
        <p className="flex items-baseline gap-2 text-xs text-muted-foreground">
          <span className="me-auto font-medium">{tp('steps')}</span>
          <span className="w-14 text-end">{tp('tokens')}</span>
          <span className="w-14 text-end">{tp('cost')}</span>
          <span className="w-12 text-end">{tp('took')}</span>
        </p>
        <ul className="-mx-2 flex flex-col gap-0.5">
          {run.steps.map((step) => (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => onOpenStep(step.id)}
                className={cn(
                  'flex h-[30px] w-full items-center gap-2 rounded-md px-2 text-start text-sm hover:bg-muted',
                  openStepId === step.id && 'bg-muted',
                )}
              >
                <WorkflowStepStatus status={step.status} />
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {step.name}
                  {step.round > 1 && (
                    <span className="text-muted-foreground">
                      {' '}
                      · {tp('round')} {step.round}
                    </span>
                  )}
                </span>
                <span className="w-14 text-end text-xs tabular-nums">
                  {formatCount(step.inputTokens + step.outputTokens)}
                </span>
                <span className="w-14 text-end text-xs tabular-nums">{formatCost(step.cost)}</span>
                <span className="w-12 text-end text-xs tabular-nums">
                  {tookMs(step.createdAt, step.finishedAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
