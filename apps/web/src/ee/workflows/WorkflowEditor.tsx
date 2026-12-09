'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ReactFlowProvider } from '@xyflow/react';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import PageHeader from '@/components/common/page/PageHeader';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import { usePermissions } from '@/hooks/usePermissions';
import WorkflowCanvas from './WorkflowCanvas';
import WorkflowRunsDock from './WorkflowRunsDock';
import WorkflowStatusDot from './WorkflowStatusDot';
import WorkflowToolbar from './WorkflowToolbar';
import { stepStatuses } from './workflowFlow';
import { useWorkflow, useWorkflowRun } from './useWorkflows';

// One workflow on its canvas, its run history docked below.
export default function WorkflowEditor({
  projectKey,
  workflowId,
  backHref,
  onBack,
}: {
  projectKey: string;
  workflowId: number;
  backHref: string;
  onBack: () => void;
}) {
  const t = useTranslations('zuna.workflows');
  const { can } = usePermissions();
  const query = useWorkflow(projectKey, workflowId);
  const workflow = query.data ?? null;
  const [openRunId, setOpenRunId] = useState<number | null>(null);
  const run = useWorkflowRun(projectKey, workflowId, openRunId).data;
  const agents = useAgentDirectory().data ?? [];
  const canEdit = can('agent_schedules', 'edit');
  const statuses = useMemo(() => stepStatuses(run?.steps ?? []), [run]);

  useEffect(() => setOpenRunId(null), [workflowId]);
  // A workflow deleted here or elsewhere leaves the editor for the list.
  useEffect(() => {
    if (query.isError) onBack();
  }, [query.isError, onBack]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex min-h-full w-full max-w-[1600px] flex-col gap-4 px-4 pt-5 pb-4 sm:px-6 lg:px-8">
        <div>
          <Button variant="ghost" size="sm" className="-ms-2 mb-2 text-muted-foreground" asChild>
            <Link href={backHref}>
              <ArrowLeft className="rtl:rotate-180" />
              {t('all')}
            </Link>
          </Button>
          <PageHeader
            title={workflow?.name ?? ''}
            description={
              workflow && (
                <span className="flex items-center gap-2">
                  <WorkflowStatusDot status={workflow.status} />
                  {workflow.status === 'paused' ? t('pausedHint') : t('active')}
                  {!canEdit && <span>· {t('readOnly')}</span>}
                </span>
              )
            }
            actions={
              workflow && (
                <WorkflowToolbar
                  projectKey={projectKey}
                  workflow={workflow}
                  onDeleted={onBack}
                  onRunStarted={setOpenRunId}
                  canEdit={canEdit}
                  canDelete={can('agent_schedules', 'delete')}
                />
              )
            }
            className="mb-0"
          />
        </div>
        {!workflow ? (
          <Skeleton className="min-h-[420px] flex-1" />
        ) : (
          <>
            <ReactFlowProvider key={workflow.id}>
              <WorkflowCanvas
                projectKey={projectKey}
                workflow={workflow}
                agents={agents}
                canEdit={canEdit}
                statuses={statuses}
              />
            </ReactFlowProvider>
            <WorkflowRunsDock
              projectKey={projectKey}
              workflowId={workflow.id}
              canEdit={canEdit}
              openRunId={openRunId}
              onOpenRun={setOpenRunId}
            />
          </>
        )}
      </div>
    </div>
  );
}
