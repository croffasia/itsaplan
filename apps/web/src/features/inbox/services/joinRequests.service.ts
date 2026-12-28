import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acceptJoinRequest,
  declineJoinRequest,
  getJoinRequest,
  reopenJoinRequest,
  type JoinRequest,
} from '@/lib/api/endpoints/joinRequests';
import { qk } from '@/services/queryKeys';

export function useJoinRequestQuery(id: number) {
  return useQuery({ queryKey: qk.joinRequest(id), queryFn: () => getJoinRequest(id) });
}

// The answers to a request. Each returns the request as it is now.
export function useAnswerJoinRequest(id: number) {
  const qc = useQueryClient();
  const onSuccess = (request: JoinRequest) => qc.setQueryData(qk.joinRequest(id), request);
  return {
    accept: useMutation({
      mutationFn: (body: { projectId: number; roleId?: number }) => acceptJoinRequest(id, body),
      onSuccess,
    }),
    decline: useMutation({ mutationFn: () => declineJoinRequest(id), onSuccess }),
    reopen: useMutation({ mutationFn: () => reopenJoinRequest(id), onSuccess }),
  };
}
