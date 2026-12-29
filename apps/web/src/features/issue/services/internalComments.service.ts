import {
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { revScope } from '@/utils/revScopes';
import { ApiError } from '@/lib/api/core/client';
import {
  deleteInternalComment,
  listInternalComments,
  saveInternalComment,
} from '@/lib/api/endpoints/internalComments';

export interface InternalCommentScope {
  projectId: number;
  issueId: number;
  userId: string;
}

const key = (scope: InternalCommentScope) => ['internalComments', scope] as const;

export function useInternalComments(scope: InternalCommentScope) {
  const query = useInfiniteQuery({
    queryKey: key(scope),
    queryFn: ({ pageParam, signal }) => listInternalComments(scope, pageParam, signal),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => (page.items.length === 50 ? page.items.at(-1)?.id : undefined),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
  });
  const targets = [key(scope)];
  useLiveRefresh({
    scope: revScope.internalComments(scope.projectId),
    targets,
    baseline: query.data?.pages[0]?.rev,
    enabled: !query.isError,
  });
  useLiveRefresh({ scope: revScope.issue(scope.issueId), targets });
  return query;
}

export function useChangeInternalComment(scope: InternalCommentScope, id?: number) {
  const qc = useQueryClient();
  const mutationKey = [...key(scope), id];
  // A save may still be running when the section reopens.
  const pending = useIsMutating({ mutationKey }) > 0;
  const mutation = useMutation({
    mutationKey,
    mutationFn: async (body: string | null) => {
      if (body === null && id != null) await deleteInternalComment(scope, id);
      else if (body !== null) await saveInternalComment(scope, body, id);
    },
    gcTime: 0,
    // Recheck read access on a refused write too.
    onSettled: (_, error) => {
      if (!error || (error instanceof ApiError && [401, 403, 404, 409].includes(error.status)))
        return qc.invalidateQueries({ queryKey: key(scope) });
    },
  });
  return { mutateAsync: mutation.mutateAsync, isPending: pending || mutation.isPending };
}
