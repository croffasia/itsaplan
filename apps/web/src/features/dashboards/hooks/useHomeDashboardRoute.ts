import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { HomeDashboard } from '@/lib/api/endpoints/homeDashboards';
import { useHomeDashboardsQuery } from '@/services/homeDashboards.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useShellRoute } from '@/hooks/useShellRoute';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDashboardPath, homeDashboardsPath } from '@/utils/paths';

// The Home dashboard the address names. One of another workspace opens under that workspace.
// One the caller does not see (deleted, or someone else's private one) goes to the dashboards
// page once a fetch has answered: the list may predate a dashboard just made.
export function useHomeDashboardRoute(): HomeDashboard | undefined {
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const id = useShellRoute().homeDashboardId;
  const { data, isFetching } = useHomeDashboardsQuery();
  const workspaces = useWorkspacesQuery().data;
  const routed = data?.find((d) => d.id === id);
  const slug = workspaces?.find((w) => w.id === routed?.workspaceId)?.slug;
  const missing = data !== undefined && !isFetching && !routed;

  useEffect(() => {
    if (routed && slug && slug !== ws) router.replace(homeDashboardPath(slug, routed.id));
    else if (missing) router.replace(homeDashboardsPath(ws));
  }, [routed, slug, missing, ws, router]);

  return slug === ws ? routed : undefined;
}
