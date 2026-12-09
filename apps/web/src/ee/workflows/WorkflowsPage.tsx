'use client';

import { useState } from 'react';
import { notFound, useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import SectionPageView from '@/components/common/page/SectionPageView';
import RequirePermission from '@/components/common/permissions/RequirePermission';
import { SettingsHeaderAddButton } from '@/features/settings/components/crud/SettingsHeaderAddButton';
import { Skeleton } from '@/components/ui/skeleton';
import { useShell } from '@/context/shellContext';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useSettingsSectionText } from '@/hooks/useSectionLabels';
import { aiTeamSectionPath } from '@/utils/paths';
import { revScope } from '@/utils/revScopes';
import WorkflowCreateDialog from './WorkflowCreateDialog';
import WorkflowEditor from './WorkflowEditor';
import WorkflowList from './WorkflowList';
import { useWorkflows, workflowKeys } from './useWorkflows';

// /agents/workflows lists the project's workflows; /agents/workflows/:id opens one.
export default function WorkflowsPage() {
  const text = useSettingsSectionText()('workflows');
  const t = useTranslations('zuna.workflows');
  const { project } = useShell();
  const projectKey = project?.project.ref ?? '';
  const router = useRouter();
  const { rest = [] } = useParams<{ rest?: string[] }>();
  const [creating, setCreating] = useState(false);
  const list = useWorkflows(projectKey).data;
  const open = (id?: number) => router.push(aiTeamSectionPath(projectKey, 'workflows', id));

  useLiveRefresh({
    scope: project ? revScope.workflows(project.project.id) : null,
    targets: [workflowKeys.all(projectKey)],
  });

  if (rest.length > 1 || (rest[0] != null && !/^\d+$/.test(rest[0]))) notFound();

  if (rest[0] != null) {
    return (
      <RequirePermission resource="agent_schedules" action="read">
        <WorkflowEditor
          projectKey={projectKey}
          workflowId={Number(rest[0])}
          backHref={aiTeamSectionPath(projectKey, 'workflows')}
          onBack={() => open()}
        />
      </RequirePermission>
    );
  }

  return (
    <SectionPageView
      title={text.label}
      description={text.description}
      wide
      actions={
        <SettingsHeaderAddButton
          resource="agent_schedules"
          label={t('new')}
          onClick={() => setCreating(true)}
        />
      }
    >
      <RequirePermission resource="agent_schedules" action="read">
        {!list ? (
          <Skeleton className="h-48 w-full" />
        ) : list.length === 0 ? (
          <div className="flex flex-1 flex-col">
            <EmptyState title={t('emptyTitle')} description={t('emptyHint')} />
          </div>
        ) : (
          <WorkflowList projectKey={projectKey} workflows={list} onOpen={open} />
        )}
      </RequirePermission>
      {creating && (
        <WorkflowCreateDialog
          projectKey={projectKey}
          onCreated={open}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
