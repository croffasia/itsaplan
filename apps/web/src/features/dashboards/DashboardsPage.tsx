'use client';

import { useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { dashboardPath, dashboardsPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDashboardsQuery } from '@/services/dashboards.service';
import { useDashboardEditor } from './hooks/useDashboardEditor';
import DashboardSkeleton from './components/DashboardSkeleton';
import DashboardTabs from './components/DashboardTabs';
import DashboardView from './components/DashboardView';

// The dashboards section: a tab strip of named dashboards over a grid of analytics
// widgets. The active dashboard comes from the route; with none selected the
// built-in Overview stays active even when the project also has saved dashboards.
// Layout edits are local until saved (see useDashboardEditor).
export default function DashboardsPage() {
  const t = useTranslations('dashboards');
  const { project } = useShell();
  const { can } = usePermissions();
  const params = useParams<{ dashboardId?: string }>();
  const router = useRouter();
  const projectKey = useShellRoute().projectKey ?? '';
  const ws = useWorkspaceSlug();

  const { data: dashboards, isLoading, isFetching, isSuccess } = useDashboardsQuery(projectKey);

  const list = dashboards ?? [];
  const parsedRouteId = params.dashboardId ? Number(params.dashboardId) : null;
  const routeId =
    parsedRouteId != null && Number.isSafeInteger(parsedRouteId) && parsedRouteId > 0
      ? parsedRouteId
      : null;
  const activeDashboardId = routeId;
  useDocumentTitle(
    titlePath(
      project?.project.name,
      isSuccess && list.find((dashboard) => dashboard.id === routeId)?.name,
    ),
  );
  const missingDashboard =
    isSuccess &&
    !isFetching &&
    params.dashboardId != null &&
    (routeId == null || !list.some((dashboard) => dashboard.id === routeId));

  const selectDashboard = (id: number | null) =>
    router.push(id != null ? dashboardPath(ws, projectKey, id) : dashboardsPath(ws, projectKey));

  const editor = useDashboardEditor(projectKey, list, activeDashboardId, selectDashboard);

  useEffect(() => {
    if (missingDashboard) router.replace(dashboardsPath(ws, projectKey));
  }, [missingDashboard, ws, projectKey, router]);

  if (!project || isLoading || missingDashboard) return <DashboardSkeleton />;

  if (!can('dashboards', 'read')) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
        {t('noAccess')}
      </div>
    );
  }

  return (
    <DashboardView
      key={activeDashboardId ?? 'default'}
      project={project}
      editor={editor}
      unsaved={editor.isVirtual}
      // Saving Overview creates a dashboard; saved layouts require edit permission.
      canEdit={can('dashboards', editor.isVirtual ? 'create' : 'edit')}
      tabs={(actions) => (
        <DashboardTabs
          dashboards={list}
          activeDashboardId={activeDashboardId}
          isVirtual={editor.isVirtual}
          onSelect={editor.selectDashboard}
          onNewDashboard={(name) => void editor.createDashboard(name)}
          onRename={(d, name) => void editor.renameDashboard(d, name)}
          onDelete={(d) => void editor.deleteDashboard(d)}
          onReorder={editor.reorderDashboards}
          actions={actions}
        />
      )}
    />
  );
}
