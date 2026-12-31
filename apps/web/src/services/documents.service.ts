import { hashKey, keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  compareDocumentVersions,
  listDocuments,
  searchWorkspaceDocuments,
} from '@/lib/api/endpoints/documents';
import { qk } from '@/services/queryKeys';

export const documentsQuery = (spaceKey: string, q = '', archived = false) => ({
  queryKey: qk.documents(spaceKey, q, archived),
  queryFn: () => listDocuments(spaceKey, q || undefined, archived),
  staleTime: 30_000,
});

// The pages of the Docs whose title or content matches q, every one for an empty q.
// keepHits: while a changed q loads, the hits of the search before stay. The whole list
// read for an empty q is no search result, so it does not.
export function useDocumentsQuery(
  spaceKey: string | null,
  q = '',
  archived = false,
  enabled = true,
  keepHits = false,
) {
  return useQuery({
    ...documentsQuery(spaceKey ?? '', q, archived),
    enabled: enabled && spaceKey != null,
    placeholderData: keepHits
      ? (previous, previousQuery) =>
          previousQuery?.queryHash === hashKey(qk.documents(spaceKey ?? '', '', archived))
            ? undefined
            : previous
      : undefined,
  });
}

// The live pages of the Docs a workspace's Home shows whose title or text matches q. An empty q
// asks for none, or with `all` for every page, as a picker does, keeping the last hits on screen.
// `linkable` keeps those the caller may link to an initiative.
export function useWorkspaceDocumentsSearchQuery(
  workspaceId: number | null,
  projectIds: number[],
  q: string,
  all = false,
  linkable = false,
) {
  return useQuery({
    queryKey: qk.workspaceDocumentsSearch(workspaceId ?? 0, projectIds, q, linkable),
    queryFn: () => searchWorkspaceDocuments(workspaceId!, projectIds, q, linkable),
    enabled: workspaceId !== null && (all || q.length > 0),
    placeholderData: all ? keepPreviousData : undefined,
  });
}

// A page at two saved versions. Both are fixed once `to` is given; without it the comparison
// ends at the current version, which may move.
export function useDocumentChangesQuery(documentId: number, from: number, to?: number) {
  return useQuery({
    queryKey: ['documents', 'changes', documentId, from, to ?? null],
    queryFn: () => compareDocumentVersions(documentId, from, to),
    staleTime: to ? Infinity : 0,
    // Stepping through versions keeps the last comparison up until the next one arrives.
    placeholderData: keepPreviousData,
  });
}
