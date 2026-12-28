import { useApprovalsQuery } from '@/services/agentApprovals.service';
import { useCurrentWorkspace } from './useCurrentWorkspace';

const SHOWN = 10;

// The newest requests of the workspace's agents that wait for the person.
export function useMyApprovals() {
  const workspaceId = useCurrentWorkspace()?.id;
  const { data, isPending } = useApprovalsQuery(
    { scope: workspaceId ? { workspaceId } : undefined, state: 'open', mine: true },
    workspaceId !== undefined,
  );
  return { items: data?.pages[0]?.items.slice(0, SHOWN) ?? [], isPending };
}
