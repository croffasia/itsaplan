import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useWorkspacesQuery } from '@/services/workspaces.service';

// The workspace the path names (/acme/…), or null off those routes and while the list loads.
export function useRouteWorkspaceId(): number | null {
  const slug = useWorkspaceSlug();
  const { data } = useWorkspacesQuery();
  return data?.find((workspace) => workspace.slug === slug)?.id ?? null;
}
