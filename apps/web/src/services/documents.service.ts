import { hashKey, useQuery } from '@tanstack/react-query';
import { listDocuments } from '@/lib/api/endpoints/documents';
import { qk } from '@/services/queryKeys';

export const documentsQuery = (projectKey: string, q = '', archived = false) => ({
  queryKey: qk.documents(projectKey, q, archived),
  queryFn: () => listDocuments(projectKey, q || undefined, archived),
  staleTime: 30_000,
});

// The project's documents whose title or content matches q, every one for an empty q.
// keepHits: while a changed q loads, the hits of the search before stay. The whole list
// read for an empty q is no search result, so it does not.
export function useDocumentsQuery(
  projectKey: string | null,
  q = '',
  archived = false,
  enabled = true,
  keepHits = false,
) {
  return useQuery({
    ...documentsQuery(projectKey ?? '', q, archived),
    enabled: enabled && projectKey != null,
    placeholderData: keepHits
      ? (previous, previousQuery) =>
          previousQuery?.queryHash === hashKey(qk.documents(projectKey ?? '', '', archived))
            ? undefined
            : previous
      : undefined,
  });
}
