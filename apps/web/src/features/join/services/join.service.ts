import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { acceptInvite } from '@/lib/api/endpoints/invites';
import { createJoinRequests, listJoinableWorkspaces } from '@/lib/api/endpoints/joinRequests';
import { qk } from '@/services/queryKeys';

// verified is in the key so the list is asked again once the address is confirmed.
export function useJoinableWorkspacesQuery(search: string, verified: boolean) {
  return useQuery({
    queryKey: qk.joinableWorkspacesSearch(search, verified),
    queryFn: () => listJoinableWorkspaces(search),
    placeholderData: keepPreviousData,
    retry: false,
  });
}

// Accepts the ticked invitations, then asks the ticked workspaces, in one go: refreshing the
// lists after the first accepted invitation would open the app and drop the rest.
export function useJoinStartContinue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { tokens: string[]; workspaceIds: number[] }) => {
      for (const token of input.tokens) await acceptInvite(token);
      if (input.workspaceIds.length > 0) await createJoinRequests(input.workspaceIds);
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
