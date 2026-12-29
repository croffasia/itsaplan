import { useWorkspacesQuery } from '@/services/workspaces.service';

// Whether the reader is the owner or a manager of the workspace.
export function useManagesWorkspace(workspaceId: number | undefined): boolean {
  const { data } = useWorkspacesQuery();
  return data?.some((one) => one.id === workspaceId && one.role !== null) ?? false;
}
