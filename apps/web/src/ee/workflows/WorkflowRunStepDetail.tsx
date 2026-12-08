'use client';

import { useTranslations } from 'next-intl';
import CopyButton from '@/components/common/CopyButton';
import WorkflowStepStatus from './WorkflowStepStatus';
import type { WorkflowRunStep } from './useWorkflows';

const LABEL = 'text-xs font-medium text-muted-foreground';
const BOX = 'flex flex-col gap-3 rounded-lg bg-muted/50 px-3.5 py-3 text-sm';
const TEXT = 'whitespace-pre-wrap break-words';

// The open step: what it got, with the notes of a send back, and what it returned.
export default function WorkflowRunStepDetail({ step }: { step: WorkflowRunStep | null }) {
  const t = useTranslations('zuna.workflows');
  const tp = useTranslations('sections.previews.workflows');
  if (!step) return <p className="p-4 text-sm text-muted-foreground">{t('noStep')}</p>;
  return (
    <div className="min-w-0 overflow-y-auto">
      <div className="flex h-12 items-center gap-3 bg-muted/30 px-4 text-[13px]">
        <span dir="auto" className="truncate font-medium">
          {step.name}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <WorkflowStepStatus status={step.status} />
          {t(`status.${step.status}`)}
        </span>
        <span className="shrink-0 text-muted-foreground">
          {tp('round')} {step.round}
        </span>
        {step.agentName && <span className="truncate text-muted-foreground">{step.agentName}</span>}
      </div>
      <div className="grid gap-0 lg:grid-cols-2">
        <section className="flex min-w-0 flex-col gap-2 px-4 py-3">
          <p className={LABEL}>{tp('got')}</p>
          <div className={BOX}>
            <div>
              <p className="text-xs font-medium">{tp('task')}</p>
              <p dir="auto" className={TEXT}>
                {step.task}
              </p>
            </div>
            {step.input && (
              <p dir="auto" className={TEXT}>
                {step.input}
              </p>
            )}
            {step.notes && (
              <div>
                <p className="text-xs font-medium">{tp('notes')}</p>
                <p dir="auto" className={TEXT}>
                  {step.notes}
                </p>
              </div>
            )}
          </div>
        </section>
        <section className="flex min-w-0 flex-col gap-2 px-4 py-3">
          <p className={`${LABEL} flex items-center justify-between`}>
            {tp('returned')}
            {step.output && <CopyButton text={step.output} />}
          </p>
          <div className={BOX}>
            {step.error && (
              <p className="text-destructive">
                {t('error')}: {step.error}
              </p>
            )}
            <p dir="auto" className={TEXT}>
              {step.output ?? (step.error ? '' : t('noOutput'))}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
