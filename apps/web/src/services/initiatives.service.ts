import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import type { Page } from '@/lib/api/core/paging';
import type { FeedCursor } from '@/lib/api/endpoints/activity';
import {
  type Initiative,
  type InitiativeFilter,
  type InitiativeGroup,
  type InitiativePatch,
  type InitiativeScope,
  type InitiativeGrouping,
  type InitiativeTarget,
  type NewInitiativeInput,
  initiativePermissions,
  initiativeScopeKey,
  listInitiativeLabelOptions,
  listLinkableInitiatives,
  listInitiativeGroups,
  listInitiativeOwnerOptions,
  listInitiatives,
  listInitiativeOptions,
  searchInitiatives,
  getInitiative,
  getInitiativeReport,
  getInitiativeProgress,
  setInitiativeFavorite,
  createInitiative,
  updateInitiative,
  deleteInitiative,
  listInitiativeFeed,
} from '@/lib/api/endpoints/initiatives';
import { qk } from '@/services/queryKeys';

// The groups of a list, each with its first page. The groups on screen stay while another
// filter loads, but not while another grouping does: their keys name nothing in it.
export function useInitiativeGroupsQuery(
  scope: InitiativeScope | null,
  grouping: InitiativeGrouping | 'health',
  filter: InitiativeFilter,
  pageSize: number,
) {
  return useQuery({
    queryKey: qk.initiativeGroups(scope ? initiativeScopeKey(scope) : '', grouping, {
      filter,
      pageSize,
    }),
    queryFn: () => listInitiativeGroups(scope!, grouping, filter, pageSize),
    enabled: scope != null,
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[4] === grouping ? previous : undefined,
  });
}

// One page of a group after the first, which the groups read already carries: the list read
// with `filter` narrowed to the group. For useQueries, one entry per page "Show more" asked for.
export const initiativeGroupPageQuery = (
  scope: InitiativeScope,
  filter: InitiativeFilter,
  page: number,
  pageSize: number,
) => ({
  queryKey: qk.initiatives(initiativeScopeKey(scope), { more: filter, page, pageSize }),
  queryFn: () => listInitiatives(scope, { ...filter, page, pageSize }),
});

export function useInitiativePermissionsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.initiativePermissions(workspaceId ?? 0),
    queryFn: () => initiativePermissions(workspaceId!),
    enabled: workspaceId != null,
  });
}

// The labels an initiative may take; `teamId` alone for a new one.
export function useInitiativeLabelOptionsQuery(
  workspaceId: number | null,
  params: { teamId?: number | null; initiativeId?: number },
) {
  return useQuery({
    queryKey: qk.initiativeLabelOptions(workspaceId ?? 0, params),
    queryFn: () => listInitiativeLabelOptions(workspaceId!, params),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
  });
}

// The open initiatives an issue of `projectId` can join, or, without a project, those of the
// workspace: the 5 most recently active, or up to 20 matches of the search.
export function useLinkableInitiativesQuery(
  workspaceId: number | null,
  params: { search?: string; projectId?: number },
) {
  return useQuery({
    queryKey: qk.linkableInitiatives(workspaceId ?? 0, params),
    queryFn: () => listLinkableInitiatives(workspaceId!, params),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
  });
}

export function useInitiativeOwnerOptionsQuery(workspaceId: number | null) {
  return useQuery({
    queryKey: qk.initiativeOwnerOptions(workspaceId ?? 0),
    queryFn: () => listInitiativeOwnerOptions(workspaceId!),
    enabled: workspaceId != null,
    placeholderData: keepPreviousData,
  });
}

// A project's open initiatives, for filters and charts. Read under work items, so it works
// for a role without access to the initiatives pages. `include` keeps the chosen
// ones listed after they close or leave the project's list.
export function useInitiativeOptionsQuery(
  projectKey: string | null,
  params: { search?: string; include?: number[] } = {},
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

// A list read: the groups of a list, or one more page of a group.
type InitiativeList = InitiativeGroup[] | Page<Initiative>;

const listItems = (list: InitiativeList) =>
  Array.isArray(list) ? list.flatMap((group) => group.items) : list.items;

// An initiative opened from a list shows the list's copy until its own read answers.
function listedInitiative(qc: QueryClient, id: number | null) {
  for (const [, list] of qc.getQueriesData<InitiativeList>({ queryKey: qk.initiativeLists })) {
    const found = list && listItems(list).find((item) => item.id === id);
    if (found) return found;
  }
}

export function useInitiativeQuery(id: number | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.initiative(id ?? 0),
    queryFn: () => getInitiative(id!),
    enabled: id != null,
    placeholderData: () => listedInitiative(qc, id),
  });
}

// An initiative with its report's summary and burnup, for a dashboard.
export function useInitiativeProgressQuery(id: number | null) {
  return useQuery({
    queryKey: qk.initiativeProgress(id ?? 0),
    queryFn: () => getInitiativeProgress(id!),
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

// A change to one initiative can move it in every list: a global one is listed in several
// projects and under Home. `projectKey` names the project whose board shows it, when there is one.
function useInvalidateInitiatives() {
  const qc = useQueryClient();
  return (projectKey?: string | null) => {
    qc.invalidateQueries({ queryKey: qk.anyInitiatives });
    qc.invalidateQueries({ queryKey: qk.anyInitiative });
    if (projectKey) qc.invalidateQueries({ queryKey: qk.project(projectKey) });
  };
}

// Writes a change into the cached initiative and into every cached list that holds it, so it
// shows before the server answers. The fields the server derives (owner, team, labels, progress,
// health) follow with the refetch. Returns the cache as it was, to put back if the write fails.
async function writeInitiative(
  qc: QueryClient,
  id: number,
  fields: InitiativePatch & { favorite?: boolean },
) {
  const own = { queryKey: qk.initiative(id), exact: true };
  const lists = { queryKey: qk.initiativeLists };
  await Promise.all([qc.cancelQueries(own), qc.cancelQueries(lists)]);
  const before: [QueryKey, unknown][] = [...qc.getQueriesData(own), ...qc.getQueriesData(lists)];
  const write = (item: Initiative) => (item.id === id ? { ...item, ...fields } : item);
  qc.setQueryData<Initiative>(qk.initiative(id), (item) => item && write(item));
  qc.setQueriesData<InitiativeList>(lists, (list) => {
    if (!list) return list;
    if (Array.isArray(list))
      return list.map((group) => ({ ...group, items: group.items.map(write) }));
    return { ...list, items: list.items.map(write) };
  });
  return before;
}

function restoreInitiatives(qc: QueryClient, before: [QueryKey, unknown][] | undefined) {
  for (const [key, data] of before ?? []) qc.setQueryData(key, data);
}

export function useSetInitiativeFavorite() {
  const invalidate = useInvalidateInitiatives();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: number; favorite: boolean }) =>
      setInitiativeFavorite(id, favorite),
    onMutate: ({ id, favorite }) => writeInitiative(qc, id, { favorite }),
    onError: (_err, _vars, before) => restoreInitiatives(qc, before),
    onSettled: () => {
      invalidate();
      void qc.invalidateQueries({ queryKey: qk.anyFavorites });
    },
  });
}

export function useCreateInitiative(target: InitiativeTarget | null) {
  const invalidate = useInvalidateInitiatives();
  return useMutation({
    mutationFn: (input: NewInitiativeInput) => createInitiative(target!, input),
    onSuccess: () => invalidate(target && 'projectKey' in target ? target.projectKey : null),
  });
}

export function useUpdateInitiative(projectKey?: string | null) {
  const invalidate = useInvalidateInitiatives();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: InitiativePatch }) =>
      updateInitiative(id, patch),
    onMutate: ({ id, patch }) => writeInitiative(qc, id, patch),
    onError: (_err, _vars, before) => restoreInitiatives(qc, before),
    onSettled: (_data, _err, { id }) => {
      invalidate(projectKey);
      qc.invalidateQueries({ queryKey: qk.initiativeFeed(id) });
    },
  });
}

// Deleting an initiative unlinks its issues, so the boards that show them change too.
export function useDeleteInitiative() {
  const invalidate = useInvalidateInitiatives();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteInitiative(id),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: qk.anyProject });
      qc.invalidateQueries({ queryKey: qk.anyBoardIssues });
    },
  });
}

// The initiative's feed (its own events plus its linked issues' activity), paged
// newest first. Each page is 25 items; getNextPageParam yields the server's cursor
// until it returns null.
export function useInitiativeFeedQuery(id: number | null) {
  return useInfiniteQuery({
    queryKey: qk.initiativeFeed(id ?? 0),
    // Comments are read in the Discussion tab.
    queryFn: ({ pageParam }) =>
      listInitiativeFeed(id!, { cursor: pageParam, limit: 25, changes: true }),
    initialPageParam: null as FeedCursor | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: id != null,
  });
}
