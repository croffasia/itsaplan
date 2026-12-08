'use client';

import { useEffect, useMemo, useState } from 'react';
import { notFound, useParams, useRouter } from 'next/navigation';
import { ReactFlowProvider } from '@xyflow/react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import PageHeader from '@/components/common/page/PageHeader';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { SettingsHeaderAddButton } from '@/features/settings/components/crud/SettingsHeaderAddButton';
import { Skeleton } from '@/components/ui/skeleton';
import { useShell } from '@/context/shellContext';
import { useAgentDirectory } from '@/hooks/useProjectAgents';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePermissions } from '@/hooks/usePermissions';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { aiTeamSectionPath } from '@/utils/paths';
import { revScope } from '@/utils/revScopes';
import WorkflowCanvas from './WorkflowCanvas';
import WorkflowCreateDialog from './WorkflowCreateDialog';
import WorkflowRunsDock from './WorkflowRunsDock';
import WorkflowToolbar from './WorkflowToolbar';
import { stepStatuses } from './workflowFlow';
import { useWorkflow, useWorkflowRun, useWorkflows, workflowKeys } from './useWorkflows';

// The project's agent workflows: one open on its canvas, its run history docked below.
export default function WorkflowsPage() {
  const text = useSettingsSectionText()('workflows');
  const t = useTranslations('zuna.workflows');
  const { project } = useShell();
  const { can } = usePermissions();
  const projectKey = project?.project.ref ?? '';
  const list = useWorkflows(projectKey).data;
  const router = useRouter();
  // /agents/workflows/:id names the open workflow; without one, or with one that is gone,
  // the first one opens.
  const { rest = [] } = useParams<{ rest?: string[] }>();
  const chosenId = rest[0] != null ? Number(rest[0]) : null;
  const [openRunId, setOpenRunId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const openId = list?.find((one) => one.id === chosenId)?.id ?? list?.[0]?.id ?? null;
  const open = (id: number | null) =>
    router.push(aiTeamSectionPath(projectKey, 'workflows', id ?? undefined));
  const workflow = useWorkflow(projectKey, openId).data ?? null;
  const run = useWorkflowRun(projectKey, openId, openRunId).data;
  const agents = useAgentDirectory().data ?? [];
  const canEdit = can('agent_schedules', 'edit');

  useLiveRefresh({
    scope: project ? revScope.workflows(project.project.id) : null,
    targets: [workflowKeys.all(projectKey)],
  });

  useEffect(() => setOpenRunId(null), [openId]);

  // The URL names the workflow on screen, so a link to it opens it.
  useEffect(() => {
    if (list && openId !== chosenId) {
      router.replace(aiTeamSectionPath(projectKey, 'workflows', openId ?? undefined));
    }
  }, [list, openId, chosenId, projectKey, router]);

  const statuses = useMemo(() => stepStatuses(run?.steps ?? []), [run]);
  if (rest.length > 1 || (rest[0] != null && !/^\d+$/.test(rest[0]))) notFound();

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="mx-auto w-full max-w-[1600px] px-4 pt-5 sm:px-6 lg:px-8">
        <PageHeader
          title={text.label}
          description={text.description}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {workflow && list && (
                <WorkflowToolbar
                  projectKey={projectKey}
                  list={list}
                  workflow={workflow}
                  onOpen={open}
                  onRunStarted={setOpenRunId}
                  canEdit={canEdit}
                  canDelete={can('agent_schedules', 'delete')}
                />
              )}
              <SettingsHeaderAddButton
                resource="agent_schedules"
                label={t('new')}
                onClick={() => setCreating(true)}
              />
            </div>
          }
          className="mb-5"
        />
        {workflow && !canEdit && (
          <p className="mb-3 text-sm text-muted-foreground">{t('readOnly')}</p>
        )}
      </div>
      <RequirePermission resource="agent_schedules" action="read">
        {!list || (openId != null && !workflow) ? (
          <Skeleton className="mx-4 mb-4 flex-1 sm:mx-6 lg:mx-8" />
        ) : !workflow ? (
          <div className="flex flex-1 flex-col">
            <EmptyState title={t('emptyTitle')} description={t('emptyHint')} />
          </div>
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
      </RequirePermission>
      {creating && (
        <WorkflowCreateDialog
          projectKey={projectKey}
          onCreated={open}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
