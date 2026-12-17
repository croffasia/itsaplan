import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { acceptInvite, listReceivedInvites, rejectInvite } from '@/lib/api/endpoints/invites';
import type { PageParams } from '@/lib/api/core/paging';
import { qk } from '@/services/queryKeys';

export function useReceivedInvitesQuery(
  user: { id: string; email: string; emailVerified: boolean } | undefined,
  params: PageParams,
) {
  return useQuery({
    queryKey: qk.receivedInvitesPage(user?.id ?? '', user?.email ?? '', params),
    queryFn: () => listReceivedInvites(params),
    enabled: user?.emailVerified === true,
    retry: false,
  });
}

// Accepting an invitation from a list: its team and project join the person's lists.
export function useAcceptReceivedInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: acceptInvite,
    onSuccess: () =>
      Promise.all(
        [qk.teams, qk.projects, qk.workspaces, qk.receivedInvites, ['homeCounts']].map((queryKey) =>
          qc.invalidateQueries({ queryKey, refetchType: 'all' }),
        ),
      ),
  });
}

export function useDeclineReceivedInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: rejectInvite,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.receivedInvites }),
        qc.invalidateQueries({ queryKey: ['homeCounts'] }),
      ]),
  });
}
