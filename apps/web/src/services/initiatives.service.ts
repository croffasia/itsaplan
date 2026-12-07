import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { FeedCursor } from '@/lib/api/endpoints/activity';
import {
  type InitiativeListParams,
  type InitiativePatch,
  type NewInitiativeInput,
  listInitiatives,
  listFavoriteInitiatives,
  listInitiativeOptions,
  searchInitiatives,
  initiativeCounts,
  getInitiative,
  getInitiativeReport,
  setInitiativeFavorite,
  createInitiative,
  updateInitiative,
  deleteInitiative,
  listInitiativeFeed,
} from '@/lib/api/endpoints/initiatives';
import { qk } from '@/services/queryKeys';

// A page of the project's initiatives. params filter (status/search), sort and
// page it server-side; keepPreviousData holds the current page on screen while the
// next one loads.
export function useInitiativesQuery(projectKey: string | null, params: InitiativeListParams) {
  return useQuery({
    queryKey: qk.initiatives(projectKey ?? '', params),
    queryFn: () => listInitiatives(projectKey!, params),
    enabled: projectKey != null,
    placeholderData: keepPreviousData,
  });
}

// The initiatives an issue can be linked to. Read under work items, so the picker
// works for a role without access to the initiatives pages. `include` keeps the
// linked initiative listed after it closes.
export function useInitiativeOptionsQuery(
  projectKey: string | null,
  params: { search?: string; include?: number } = {},
) {
  return useQuery({
    queryKey: qk.initiativeOptions(projectKey ?? '', params),
    queryFn: () => listInitiativeOptions(projectKey!, params),
    enabled: projectKey != null,
    placeholderData: keepPreviousData,
  });
}

// The palette's initiative search, in one project or, with a null projectId, in every
// project. The previous hits stay on screen while only the term changes; hits from the
// other scope never show in this one.
export function useInitiativeSearchQuery(
  q: string,
  projectId: number | null,
  opts: { enabled: boolean },
) {
  const term = q.trim();
  return useQuery({
    queryKey: qk.initiativeSearch(term, projectId),
    queryFn: () => searchInitiatives({ q: term, projectId: projectId ?? undefined }),
    enabled: opts.enabled && term.length > 0,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === projectId ? previous : undefined,
  });
}

// Per-status counts for the list's status tabs, independent of the current page.
export function useInitiativeCountsQuery(projectKey: string | null) {
  return useQuery({
    queryKey: qk.initiativeCounts(projectKey ?? ''),
    queryFn: () => initiativeCounts(projectKey!),
    enabled: projectKey != null,
  });
}

export function useInitiativeQuery(id: number | null) {
  return useQuery({
    queryKey: qk.initiative(id ?? 0),
    queryFn: () => getInitiative(id!),
    enabled: id != null,
  });
}

export function useInitiativeReportQuery(id: number, enabled = true) {
  return useQuery({
    queryKey: qk.initiativeReport(id),
    queryFn: () => getInitiativeReport(id),
    enabled,
  });
}

export function useFavoriteInitiativesQuery(projectKey: string | null, enabled = true) {
  return useQuery({
    queryKey: qk.favoriteInitiatives(projectKey ?? ''),
    queryFn: () => listFavoriteInitiatives(projectKey!),
    enabled: projectKey != null && enabled,
  });
}

export function useSetInitiativeFavorite(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) =>
      setInitiativeFavorite(id, favorite),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: qk.initiativesForProject(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiative(id) });
    },
  });
}

export function useCreateInitiative(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewInitiativeInput) => createInitiative(projectKey, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.initiativesForProject(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiativeCounts(projectKey) });
      qc.invalidateQueries({ queryKey: qk.project(projectKey) });
    },
  });
}

export function useUpdateInitiative(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: InitiativePatch }) =>
      updateInitiative(id, patch),
    onSuccess: (_data, { id }) => {
      qc.invalidateQueries({ queryKey: qk.initiativesForProject(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiativeCounts(projectKey) });
      qc.invalidateQueries({ queryKey: qk.project(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiative(id) });
      qc.invalidateQueries({ queryKey: qk.initiativeFeed(id) });
    },
  });
}

export function useDeleteInitiative(projectKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteInitiative(id),
    onSuccess: (_data, id) => {
      qc.invalidateQueries({ queryKey: qk.initiativesForProject(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiativeCounts(projectKey) });
      qc.invalidateQueries({ queryKey: qk.project(projectKey) });
      // Deleting an initiative unlinks its issues (initiativeId -> null), so the
      // board issues change too.
      qc.invalidateQueries({ queryKey: qk.boardIssues(projectKey) });
      qc.invalidateQueries({ queryKey: qk.initiative(id) });
    },
  });
}

// The initiative's feed (its own events plus its linked issues' activity), paged
// newest first. Each page is 25 items; getNextPageParam yields the server's cursor
// until it returns null.
export function useInitiativeFeedQuery(id: number | null) {
  return useInfiniteQuery({
    queryKey: qk.initiativeFeed(id ?? 0),
    queryFn: ({ pageParam }) => listInitiativeFeed(id!, { cursor: pageParam, limit: 25 }),
    initialPageParam: null as FeedCursor | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: id != null,
  });
}
