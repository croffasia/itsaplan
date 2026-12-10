import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useSession } from '@/lib/auth-client';
import { useAccountPreferencesQuery } from '@/services/preferences.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';
import { useWorkspaceSlug } from './useWorkspaceSlug';

// The workspace the page is in: the one its path names, else the one the user was in last,
// else their first open one. Undefined while what it needs loads and when there is none.
// Without a session the preferences never load, so the last one is not waited for.
export function useCurrentWorkspace(): WorkspaceSummary | undefined {
  const slug = useWorkspaceSlug();
  const { data: workspaces } = useWorkspacesQuery();
  const { data: session, isPending: sessionPending } = useSession();
  const prefsQuery = useAccountPreferencesQuery();
  if (!workspaces) return undefined;
  if (slug) return workspaces.find((workspace) => workspace.slug === slug);
  if (session ? prefsQuery.isPending : sessionPending) return undefined;
  return (
    workspaces.find((workspace) => workspace.id === prefsQuery.data?.lastWorkspaceId) ??
    workspaces.find((workspace) => !workspace.locked) ??
    workspaces[0]
  );
}
