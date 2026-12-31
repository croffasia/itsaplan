import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PageParams } from '@/lib/api/core/paging';
import {
  listTrash,
  purgeTrashItem,
  restoreTrashItem,
  type TrashKind,
} from '@/lib/api/endpoints/trash';
import { qk } from '@/services/queryKeys';

export function useTrashQuery(projectKey: string, params: PageParams, kind?: TrashKind) {
  return useQuery({
    queryKey: qk.trash(projectKey, { ...params, kind: kind ?? 'all' }),
    queryFn: () => listTrash(projectKey, params, kind),
    enabled: Boolean(projectKey),
  });
}

export function useRestoreTrashItem(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: TrashKind; id: string; issueId: number }) =>
      restoreTrashItem(projectKey, kind, id),
    onSuccess: (_data, { kind, issueId }) => {
      void qc.invalidateQueries({ queryKey: qk.projectTrash(projectKey) });
      void qc.invalidateQueries({ queryKey: qk.boardIssues(projectKey) });
      void qc.invalidateQueries({ queryKey: qk.archivedIssues(projectKey) });
      void qc.invalidateQueries({ queryKey: qk.issue(issueId) });
      void qc.invalidateQueries({ queryKey: qk.feed(issueId) });
      if (kind === 'attachment' || kind === 'issue') {
        void qc.invalidateQueries({ queryKey: qk.attachments(issueId) });
      }
      void qc.invalidateQueries({ queryKey: qk.anyCycles });
      void qc.invalidateQueries({ queryKey: qk.anyInitiatives });
      void qc.invalidateQueries({ queryKey: qk.anyFavorites });
    },
  });
}

export function usePurgeTrashItem(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, id }: { kind: TrashKind; id: string }) =>
      purgeTrashItem(projectKey, kind, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.projectTrash(projectKey) });
    },
  });
}
