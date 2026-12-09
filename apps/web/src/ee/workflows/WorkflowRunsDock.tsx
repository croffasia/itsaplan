'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import WorkflowRunList from './WorkflowRunList';
import WorkflowRunStepDetail from './WorkflowRunStepDetail';
import WorkflowRunSteps from './WorkflowRunSteps';
import { useCancelWorkflowRun, useWorkflowRun, useWorkflowRuns } from './useWorkflows';

// The run history under the canvas: the runs, the open one's steps, and the open step.
export default function WorkflowRunsDock({
  projectKey,
  workflowId,
  canEdit,
  openRunId,
  onOpenRun,
}: {
  projectKey: string;
  workflowId: number;
  canEdit: boolean;
  openRunId: number | null;
  onOpenRun: (id: number | null) => void;
}) {
  const t = useTranslations('sections.previews.workflows');
  const tz = useTranslations('zuna.workflows');
  const runsQuery = useWorkflowRuns(projectKey, workflowId);
  const runs = runsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const newestId = runs[0]?.id ?? null;
  const run = useWorkflowRun(projectKey, workflowId, openRunId).data ?? null;
  const cancel = useCancelWorkflowRun(projectKey, workflowId);
  const [openStepId, setOpenStepId] = useState<number | null>(null);

  // The newest run opens by default, so a run just started shows at once.
  useEffect(() => {
    if (openRunId == null && newestId != null) onOpenRun(newestId);
  }, [openRunId, newestId, onOpenRun]);

  const step =
    run?.steps.find((s) => s.id === openStepId) ?? run?.steps[run.steps.length - 1] ?? null;

  return (
    <section
      className={cn(
        'flex shrink-0 flex-col overflow-hidden rounded-lg border bg-card',
        runs.length > 0 && 'h-[280px]',
      )}
    >
      <h2 className="flex h-10 shrink-0 items-center border-b px-4 text-sm font-semibold">
        {t('runs')}
      </h2>
      {runs.length === 0 ? (
        <p className="p-4 text-sm text-muted-foreground">{tz('noRuns')}</p>
      ) : (
        <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,320fr)_minmax(0,420fr)] xl:grid-cols-[minmax(0,320fr)_minmax(0,420fr)_minmax(0,640fr)]">
          <WorkflowRunList
            runs={runs}
            hasMore={runsQuery.hasNextPage}
            loadingMore={runsQuery.isFetchingNextPage}
            onMore={() => void runsQuery.fetchNextPage()}
            openId={openRunId}
            onOpen={(id) => {
              onOpenRun(id);
              setOpenStepId(null);
            }}
          />
          <div className="hidden min-h-0 md:flex">
            {run && (
              <WorkflowRunSteps
                run={run}
                openStepId={step?.id ?? null}
                onOpenStep={setOpenStepId}
                canStop={canEdit}
                onStop={() =>
                  cancel.mutate(run.id, { onSuccess: () => toast.success(tz('stopped')) })
                }
              />
            )}
          </div>
          <div className="hidden min-h-0 xl:flex">
            {run && <WorkflowRunStepDetail step={step} />}
          </div>
        </div>
      )}
    </section>
  );
}
