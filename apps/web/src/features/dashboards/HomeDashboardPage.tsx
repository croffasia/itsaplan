'use client';

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useUpdateHomeDashboard } from '@/services/homeDashboards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { normalizeLayout } from '@/utils/dashboardWidgets';
import { canManageSources } from '@/utils/projectSources';
import { withLocalValues, withValueNames } from '@/utils/sameNameFilters';
import { EmptyState } from '@/components/common/page/EmptyState';
import DashboardSkeleton from './components/DashboardSkeleton';
import DashboardView from './components/DashboardView';
import HomeDashboardTabs from './components/home/HomeDashboardTabs';
import { useHomeDashboardRoute } from './hooks/useHomeDashboardRoute';
import { useLayoutEditor } from './hooks/useLayoutEditor';
import { mapWidgetFilters } from './utils/widgetFilters';

// A dashboard under Home. Its widgets count its projects together: the Shell loads them
// merged into one (`project.merged`), without those whose dashboards the person may not read.
export default function HomeDashboardPage() {
  const t = useTranslations('dashboards.home');
  const { project, noProjects } = useShell();
  const dashboard = useHomeDashboardRoute();
  const workspaces = useWorkspacesQuery().data ?? [];
  const updateDashboard = useUpdateHomeDashboard();
  const stored = dashboard?.layout;
  const layout = useMemo(
    () => mapWidgetFilters(normalizeLayout(stored), project, withLocalValues),
    [stored, project],
  );
  const editor = useLayoutEditor(String(dashboard?.id), layout, async (next) => {
    if (!dashboard) return;
    await updateDashboard.mutateAsync({
      id: dashboard.id,
      patch: { layout: mapWidgetFilters(next, project, withValueNames) },
    });
  });
  useDocumentTitle(dashboard?.name ?? null);

  if (dashboard && noProjects) {
    return (
      <div className="flex flex-1 flex-col">
        <HomeDashboardTabs activeId={dashboard.id} />
        <EmptyState title={t('noProjectsTitle')} description={t('noProjectsDescription')} />
      </div>
    );
  }
  if (!dashboard || !project?.merged) return <DashboardSkeleton />;

  return (
    <DashboardView
      key={dashboard.id}
      project={project}
      editor={editor}
      canEdit={canManageSources(dashboard, workspaces)}
      tabs={(actions) => <HomeDashboardTabs activeId={dashboard.id} actions={actions} />}
    />
  );
}
