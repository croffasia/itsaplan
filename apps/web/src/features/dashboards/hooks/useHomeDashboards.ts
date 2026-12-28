import { useHomeDashboardsQuery } from '@/services/homeDashboards.service';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';

// The current workspace and its Home dashboards, undefined until they load.
export function useHomeDashboards() {
  const workspace = useCurrentWorkspace();
  const dashboards = useHomeDashboardsQuery().data?.filter((d) => d.workspaceId === workspace?.id);
  return { workspace, dashboards };
}
