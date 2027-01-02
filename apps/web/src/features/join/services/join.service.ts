import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { acceptInvite } from '@/lib/api/endpoints/invites';
import { createJoinRequests, listJoinableWorkspaces } from '@/lib/api/endpoints/joinRequests';
import { qk } from '@/services/queryKeys';

export function useJoinableWorkspacesQuery(search: string) {
  return useQuery({
    queryKey: qk.joinableWorkspacesSearch(search),
    queryFn: () => listJoinableWorkspaces(search),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

// Accepts the ticked invitations, then asks the ticked workspaces, in one go: refreshing the
// lists after the first accepted invitation would open the app and drop the rest. A refused
// invitation does not stop the rest either: once another one is accepted, this screen is gone.
export function useJoinStartContinue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tokens: string[]; workspaceIds: number[] }) => {
      let refused: unknown = null;
      for (const token of input.tokens) {
        try {
          await acceptInvite(token);
        } catch (error) {
          refused ??= error;
        }
      }
      if (input.workspaceIds.length > 0) await createJoinRequests(input.workspaceIds);
      if (refused) throw refused;
    },
    onSettled: () =>
      Promise.all(
        [
          qk.teams,
          qk.projects,
          qk.workspaces,
          qk.receivedInvites,
          qk.joinableWorkspaces,
          ['homeCounts'],
        ].map((queryKey) => qc.invalidateQueries({ queryKey, refetchType: 'all' })),
      ),
  });
}
