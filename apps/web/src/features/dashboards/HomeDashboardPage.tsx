'use client';

import { useMemo } from 'react';
import { useShell } from '@/context/shellContext';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useUpdateHomeDashboard } from '@/services/homeDashboards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { normalizeLayout } from '@/utils/dashboardWidgets';
import { canManageSources } from '@/utils/projectSources';
import { withLocalValues, withValueNames } from '@/utils/sameNameFilters';
import DashboardSkeleton from './components/DashboardSkeleton';
import DashboardView from './components/DashboardView';
import HomeDashboardNoProjects from './components/home/HomeDashboardNoProjects';
import HomeDashboardTabs from './components/home/HomeDashboardTabs';
import { useHomeDashboardRoute } from './hooks/useHomeDashboardRoute';
import { useLayoutEditor } from './hooks/useLayoutEditor';
import { mapWidgetFilters } from './utils/widgetFilters';

// A dashboard under Home. Its widgets count its projects together: the Shell loads them
// merged into one (`project.merged`), without those whose dashboards the person may not read.
export default function HomeDashboardPage() {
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
        <HomeDashboardNoProjects dashboard={dashboard} />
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
