import { useTranslations } from 'next-intl';
import type { Dashboard } from '@/lib/api/endpoints/dashboards';
import { normalizeLayout, type DashboardLayout } from '@/utils/dashboardWidgets';
import {
  useCreateDashboard,
  useDeleteDashboard,
  useReorderDashboards,
  useUpdateDashboard,
} from '@/services/dashboards.service';
import { useDefaultLayout } from './useDefaultLayout';
import { useLayoutEditor } from './useLayoutEditor';

// Drives a project's dashboards section: which layout is on screen, its unsaved edits,
// and the create/rename/delete/reorder writes. The active dashboard comes from
// the route (activeDashboardId); selecting one is a navigation, not local state.
// Saving the built-in Overview creates a new dashboard.
export function useDashboardEditor(
  projectKey: string | null,
  dashboards: Dashboard[],
  activeDashboardId: number | null,
  onSelectDashboard: (id: number | null) => void,
) {
  const t = useTranslations('dashboards');
  const defaultLayout = useDefaultLayout();
  const createM = useCreateDashboard(projectKey);
  const updateM = useUpdateDashboard(projectKey);
  const deleteM = useDeleteDashboard(projectKey);
  const reorderM = useReorderDashboards(projectKey);

  const active = dashboards.find((d) => d.id === activeDashboardId) ?? null;
  const isVirtual = activeDashboardId == null;
  let baseLayout: DashboardLayout = [];
  if (isVirtual) baseLayout = defaultLayout;
  else if (active) baseLayout = normalizeLayout(active.layout);

  const createDashboard = async (name: string, layout = defaultLayout) => {
    const created = await createM.mutateAsync({ input: { name, layout } });
    onSelectDashboard(created.id);
  };

  const layoutEditor = useLayoutEditor(
    String(activeDashboardId ?? 'default'),
    baseLayout,
    async (layout) => {
      if (isVirtual) await createDashboard(t('defaultName'), layout);
      else if (active) await updateM.mutateAsync({ id: active.id, input: { layout } });
    },
  );

  const renameDashboard = (d: Dashboard, name: string) =>
    updateM.mutateAsync({ id: d.id, input: { name } });

  const deleteDashboard = async (d: Dashboard) => {
    await deleteM.mutateAsync(d.id);
    if (activeDashboardId === d.id) {
      const next = dashboards.find((x) => x.id !== d.id);
      onSelectDashboard(next ? next.id : null);
    }
  };

  const reorderDashboards = (ids: number[]) => reorderM.mutate(ids);

  return {
    ...layoutEditor,
    isVirtual,
    createDashboard,
    renameDashboard,
    deleteDashboard,
    reorderDashboards,
  };
}
