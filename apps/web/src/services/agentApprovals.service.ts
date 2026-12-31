import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  assignApproval,
  countApprovals,
  countPageApprovals,
  decideApproval,
  getApproval,
  listApprovalActionOptions,
  listApprovalActions,
  listApprovalAssignees,
  listApprovals,
  setApprovalActions,
  type ApprovalActionListParams,
  type ApprovalListParams,
} from '@/lib/api/endpoints/agentApprovals';
import type { InboxScope } from '@/lib/api/endpoints/notifications';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { qk } from '@/services/queryKeys';
import { failureText } from '@/utils/agentApproval';
import { revScope } from '@/utils/revScopes';

// Every query of the requests moves with the same marker.
function useLiveApprovals(enabled = true, background = false) {
  useLiveRefresh({ scope: revScope.approvals, targets: [qk.agentApprovals], enabled, background });
}

export function useApprovalsQuery(params: ApprovalListParams, enabled = true, background = false) {
  useLiveApprovals(enabled, background);
  return useInfiniteQuery({
    queryKey: qk.agentApprovalList(params),
    queryFn: ({ pageParam }) => listApprovals(params, pageParam),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled,
  });
}

export function useApprovalCountsQuery(
  scope: InboxScope | null,
  channel?: ApprovalListParams['channel'],
) {
  useLiveApprovals(scope !== null);
  return useQuery({
    queryKey: qk.agentApprovalCounts(scope, channel),
    queryFn: () => countApprovals(scope!, channel),
    enabled: scope !== null,
    placeholderData: keepPreviousData,
  });
}

export function usePageApprovalCountsQuery(
  page: Pick<ApprovalListParams, 'issueId' | 'documentId'>,
) {
  useLiveApprovals();
  return useQuery({
    queryKey: qk.agentApprovalPageCounts(page),
    queryFn: () => countPageApprovals(page),
  });
}

const approvalQuery = (id: number) => ({
  queryKey: qk.agentApproval(id),
  queryFn: () => getApproval(id),
});

export function useApprovalQuery(id: number) {
  useLiveApprovals();
  return useQuery(approvalQuery(id));
}

export function useApprovalsByIdQuery(ids: number[]) {
  useLiveApprovals();
  return useQueries({ queries: ids.map(approvalQuery) });
}

export function useApprovalAssigneesQuery(id: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.agentApprovalAssignees(id),
    queryFn: () => listApprovalAssignees(id),
    enabled,
  });
}

function useApprovalsChanged() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.agentApprovals });
    void qc.invalidateQueries({ queryKey: ['notifications'] });
  };
}

export function useDecideApproval(id: number) {
  const t = useTranslations('approvals.status');
  const qc = useQueryClient();
  const changed = useApprovalsChanged();
  return useMutation({
    mutationFn: (body: { approve: boolean; comment?: string }) => decideApproval(id, body),
    onSuccess: (approval) => {
      qc.setQueryData(qk.agentApproval(id), approval);
      if (approval.failed)
        toast.error(t('failed'), { description: failureText(approval.result ?? '') });
    },
    // A failure may mean that someone else decided first.
    onSettled: changed,
  });
}

export function useAssignApproval(id: number) {
  const changed = useApprovalsChanged();
  return useMutation({
    mutationFn: (userId: string) => assignApproval(id, userId),
    onSettled: changed,
  });
}

export function useApprovalActionsQuery(teamId: number | null, params: ApprovalActionListParams) {
  return useQuery({
    queryKey: qk.approvalActionPage(teamId ?? 0, params),
    queryFn: () => listApprovalActions(teamId!, params),
    enabled: teamId != null,
    placeholderData: keepPreviousData,
  });
}

export function useApprovalActionOptionsQuery(teamId: number) {
  return useQuery({
    queryKey: qk.approvalActionOptions(teamId),
    queryFn: () => listApprovalActionOptions(teamId),
  });
}

export function useSetApprovalActions(teamId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ actions, ask }: { actions: string[]; ask: boolean }) =>
      setApprovalActions(teamId, actions, ask),
    onSettled: () => void qc.invalidateQueries({ queryKey: qk.approvalActions(teamId) }),
  });
}
