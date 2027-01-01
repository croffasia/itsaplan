import { useEffect } from 'react';
import {
  keepPreviousData,
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type DocumentIssueLink,
  type DocumentAsset,
  type IssueDocumentLink,
  type NewProjectDocumentInput,
  type ProjectDocument,
  type ProjectDocumentPatch,
  type ProjectDocumentRevisionSummary,
  type DocumentVisit,
  type ProjectDocumentSummary,
  type DocumentMoveTarget,
  getDocumentSpaceSettings,
  updateDocumentSpaceSettings,
  type DocumentSpaceKey,
  type SpaceDocuments,
  listDocumentThreadsForYou,
  listWorkspaceDocuments,
  parseSpaceKey,
  listLinkableDocuments,
  spaceKeyOf,
  getDocument,
  listDocumentComments,
  listDocumentIssueLinks,
  listIssueDocumentLinks,
  linkDocumentIssue,
  unlinkDocumentIssue,
  listInitiativeDocumentLinks,
  listInitiativeDocumentLinksAcross,
  linkDocumentInitiative,
  unlinkDocumentInitiative,
  createDocument,
  duplicateDocument,
  setDocumentAccess,
  transferDocumentOwnership,
  listDocumentAccessCandidates,
  setDocumentLocked,
  archiveDocument,
  getDocumentLocation,
  moveDocument,
  restoreDocument,
  setDocumentFavorite,
  setDocumentPinned,
  listDocumentRevisions,
  visitDocument,
  listDocumentAssets,
  uploadDocumentAsset,
  deleteDocumentAsset,
  restoreDocumentRevision,
  updateDocument,
  deleteDocument,
} from '@/lib/api/endpoints/documents';
import {
  type ShareOptions,
  disableDocumentShare,
  enableDocumentShare,
  listProjectShares,
} from '@/lib/api/endpoints/share';
import { qk } from '@/services/queryKeys';
import { applyDocumentPinOrder, documentPinPlacement } from '../utils/documentHome';
import { applyOptimisticDocumentMove, type DocumentPlacement } from '../utils/documentMove';

function summaryOf(document: ProjectDocument): ProjectDocumentSummary {
  const { content: _content, contentJson: _contentJson, ...summary } = document;
  return summary;
}

function invalidateLists(qc: QueryClient, spaceKey: DocumentSpaceKey) {
  void qc.invalidateQueries({ queryKey: qk.documentLists(spaceKey) });
  void qc.invalidateQueries({ queryKey: qk.workspaceDocumentsSearches() });
}

// One space as the Home request of its workspace reads it.
export interface HomeSpace {
  key: DocumentSpaceKey;
  workspaceId: number;
  projectId: number | null;
}

// The home of one space's Docs, read through the Home request of its workspace: a write or a live
// refresh of one space refetches it alone.
async function spaceHome(space: HomeSpace, opened: number[]): Promise<SpaceDocuments | undefined> {
  const loaded = await listWorkspaceDocuments(
    space.workspaceId,
    space.projectId !== null ? [space.projectId] : [],
    opened,
  );
  return loaded.find((one) => spaceKeyOf(one, () => space.key) === space.key);
}

// The threads that wait for the caller in one space's Docs.
export const documentThreadsForYouQuery = (space: HomeSpace) => ({
  queryKey: qk.documentsForYou(space.key),
  queryFn: async () =>
    parseSpaceKey(space.key).kind === 'project'
      ? listDocumentThreadsForYou(space.key)
      : ((await spaceHome(space, [])) ?? { forYou: [] }).forYou,
  staleTime: 30_000,
});

export function useDocumentThreadsForYouQuery(spaceKey: string) {
  return useQuery({
    queryKey: qk.documentsForYou(spaceKey),
    queryFn: () => listDocumentThreadsForYou(spaceKey),
    staleTime: 30_000,
  });
}

// One space's pages for the Docs of a workspace's Home, given the pages the user opened there.
export const documentsHomeQuery = (space: HomeSpace, opened: number[]) => ({
  queryKey: qk.documentsHome(space.key, opened),
  queryFn: async () => (await spaceHome(space, opened))?.documents ?? [],
  staleTime: 30_000,
});

// What the Docs of a workspace's Home show for its own Docs, its teams' and several projects', in
// one request. It fills each space's own Home pages and forYou keys, so a write or a live refresh
// refetches one space and optimistic updates reach them. Answers with the spaces it loaded, each
// with its key and the caller's access.
export function useWorkspaceDocumentsQuery(
  workspaceId: number | null,
  projects: { id: number; ref: string }[],
  opened: (key: DocumentSpaceKey) => number[],
  openedAll: number[],
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const ids = projects.map((project) => project.id);
  const refs = new Map(projects.map((project) => [project.id, project.ref]));
  return useQuery({
    queryKey: qk.workspaceDocuments(workspaceId ?? 0, ids),
    queryFn: async () => {
      const loaded = await listWorkspaceDocuments(workspaceId!, ids, openedAll);
      return loaded
        .filter((one) => one.projectId === null || refs.has(one.projectId))
        .map((one) => {
          const key = spaceKeyOf(one, (projectId) => refs.get(projectId)!);
          const space = { key, workspaceId: one.workspaceId, projectId: one.projectId };
          queryClient.setQueryData(documentsHomeQuery(space, opened(key)).queryKey, one.documents);
          queryClient.setQueryData(documentThreadsForYouQuery(space).queryKey, one.forYou);
          return { ...one, key };
        });
    },
    enabled: enabled && workspaceId !== null,
    staleTime: 30_000,
  });
}

// Who edits a team's own Docs or the workspace's, with the people who read them.
export function useDocumentSpaceSettingsQuery(spaceKey: DocumentSpaceKey, enabled: boolean) {
  return useQuery({
    queryKey: qk.documentSpaceSettings(spaceKey),
    queryFn: () => getDocumentSpaceSettings(spaceKey),
    enabled,
  });
}

export function useUpdateDocumentSpaceSettings(spaceKey: DocumentSpaceKey) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { editors: 'everyone' | 'selected'; editorIds?: string[] }) =>
      updateDocumentSpaceSettings(spaceKey, input),
    onSuccess: (settings) => {
      qc.setQueryData(qk.documentSpaceSettings(spaceKey), settings);
      // Who may write there changed, and the rights the Home request reads with it.
      void qc.invalidateQueries({ queryKey: qk.workspaceDocumentsAll() });
    },
  });
}

// A picker keeps the hits of the last query on screen until the next ones arrive.
export function useLinkableDocumentsQuery(projectKey: string | null, q: string) {
  return useQuery({
    queryKey: qk.linkableDocuments(projectKey ?? '', q),
    queryFn: () => listLinkableDocuments(projectKey!, q),
    enabled: projectKey !== null,
    placeholderData: keepPreviousData,
  });
}

export function useDocumentQuery(spaceKey: string | null, documentId: number | null) {
  return useQuery({
    queryKey: qk.document(spaceKey ?? '', documentId ?? 0),
    queryFn: () => getDocument(documentId!),
    enabled: spaceKey != null && documentId != null,
    refetchOnMount: 'always',
  });
}

export function useDocumentCommentsQuery(spaceKey: string, documentId: number) {
  return useQuery({
    queryKey: qk.documentComments(spaceKey, documentId),
    queryFn: () => listDocumentComments(documentId),
  });
}

export function useDocumentIssueLinksQuery(
  spaceKey: string | null,
  documentId: number | null,
  enabled = true,
) {
  return useQuery<DocumentIssueLink[]>({
    queryKey: qk.documentIssueLinks(spaceKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentIssueLinks(documentId!),
    enabled: enabled && spaceKey != null && documentId != null,
  });
}

export function useIssueDocumentLinksQuery(
  spaceKey: string | null,
  issueId: number | null,
  enabled = true,
) {
  return useQuery<IssueDocumentLink[]>({
    queryKey: qk.issueDocumentLinks(spaceKey ?? '', issueId ?? 0),
    queryFn: () => listIssueDocumentLinks(spaceKey!, issueId!),
    enabled: enabled && spaceKey != null && issueId != null,
  });
}

// A link between a page and a work item. `documentKey` names the page's Docs and `projectKey` the
// work item's project, which differ for a page of a team's own Docs or of the workspace's.
interface DocumentIssueLinkInput {
  documentId: number;
  issueId: number;
  documentKey: string;
  projectKey: string;
}

function refreshIssueLinks(qc: QueryClient, input: DocumentIssueLinkInput) {
  void qc.invalidateQueries({
    queryKey: qk.documentIssueLinks(input.documentKey, input.documentId),
  });
  void qc.invalidateQueries({ queryKey: qk.issueDocumentLinks(input.projectKey, input.issueId) });
}

export function useLinkDocumentIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, issueId }: DocumentIssueLinkInput) =>
      linkDocumentIssue(documentId, issueId),
    onSuccess: (_link, input) => refreshIssueLinks(qc, input),
  });
}

export function useUnlinkDocumentIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, issueId }: DocumentIssueLinkInput) =>
      unlinkDocumentIssue(documentId, issueId),
    onSuccess: (_result, input) => refreshIssueLinks(qc, input),
  });
}

export function useInitiativeDocumentLinksQuery(
  spaceKey: string | null,
  initiativeId: number | null,
  enabled = true,
) {
  return useQuery<IssueDocumentLink[]>({
    queryKey: qk.initiativeDocumentLinks(spaceKey ?? '', initiativeId ?? 0),
    queryFn: () => listInitiativeDocumentLinks(spaceKey!, initiativeId!),
    enabled: enabled && spaceKey != null && initiativeId != null,
  });
}

export function useInitiativeDocumentLinksAcrossQuery(initiativeId: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.initiativeDocumentLinksAcross(initiativeId),
    queryFn: () => listInitiativeDocumentLinksAcross(initiativeId),
    enabled,
  });
}

// The initiative's pages as a project shows them (`projectKey`) and as Home shows them.
function refreshInitiativeLinks(qc: QueryClient, projectKey: string | null, initiativeId: number) {
  if (projectKey) {
    void qc.invalidateQueries({ queryKey: qk.initiativeDocumentLinks(projectKey, initiativeId) });
  }
  void qc.invalidateQueries({ queryKey: qk.initiativeDocumentLinksAcross(initiativeId) });
}

export function useLinkDocumentInitiative(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, initiativeId }: { documentId: number; initiativeId: number }) =>
      linkDocumentInitiative(documentId, initiativeId),
    onSuccess: (_link, { initiativeId }) => refreshInitiativeLinks(qc, projectKey, initiativeId),
  });
}

export function useUnlinkDocumentInitiative(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, initiativeId }: { documentId: number; initiativeId: number }) =>
      unlinkDocumentInitiative(documentId, initiativeId),
    onSuccess: (_result, { initiativeId }) => refreshInitiativeLinks(qc, projectKey, initiativeId),
  });
}

export function useCreateDocument(spaceKey: string | null) {
  return useDocumentMutation(spaceKey, (input: NewProjectDocumentInput) =>
    createDocument(spaceKey!, input),
  );
}

export function useDuplicateDocument(spaceKey: string | null) {
  return useDocumentMutation(
    spaceKey,
    ({
      documentId,
      version,
      title,
      parentId,
    }: {
      documentId: number;
      version: number;
      title: string;
      parentId: number | null;
    }) => duplicateDocument(documentId, { version, title, parentId }),
  );
}

function cacheDocument(qc: QueryClient, spaceKey: string, document: ProjectDocument) {
  qc.setQueryData<ProjectDocument>(qk.document(spaceKey, document.id), document);
  invalidateLists(qc, spaceKey);
}

function useDocumentMutation<TInput>(
  spaceKey: string | null,
  mutationFn: (input: TInput) => Promise<ProjectDocument>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (document) => {
      if (!spaceKey) return;
      cacheDocument(qc, spaceKey, document);
    },
  });
}

export function useSetDocumentAccess(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      version,
      isPrivate,
      memberIds,
    }: {
      documentId: number;
      version: number;
      isPrivate: boolean;
      memberIds?: string[];
    }) => setDocumentAccess(documentId, { version, isPrivate, memberIds }),
    onSuccess: (document) => {
      if (!spaceKey) return;
      cacheDocument(qc, spaceKey, document);
      // Closing a page revokes the public links of its subpages.
      void qc.invalidateQueries({ queryKey: qk.projectShares(spaceKey) });
    },
  });
}

export function useTransferDocumentOwnership(spaceKey: string | null) {
  return useDocumentMutation(
    spaceKey,
    ({
      documentId,
      version,
      ownerUserId,
    }: {
      documentId: number;
      version: number;
      ownerUserId: string;
    }) => transferDocumentOwnership(documentId, { version, ownerUserId }),
  );
}

// Who a page can be shared with: who reads its Docs.
export function useDocumentAccessCandidates(spaceKey: DocumentSpaceKey, documentId: number) {
  return useQuery({
    queryKey: qk.documentAccessCandidates(spaceKey),
    queryFn: () => listDocumentAccessCandidates(documentId),
  });
}

// The ids of the pages with a live public link. The list is read per project.
export function useSharedDocumentIds(spaceKey: DocumentSpaceKey, enabled = true) {
  return useQuery({
    queryKey: qk.projectShares(spaceKey),
    queryFn: () => listProjectShares(spaceKey),
    enabled: enabled && parseSpaceKey(spaceKey).kind === 'project',
    select: (shares) => new Set(shares.documents.map((d) => d.id)),
  });
}

// The ids of the pages whose live public link also opens their subpages.
export function useDocumentsSharedWithSubpages(spaceKey: DocumentSpaceKey, enabled: boolean) {
  return useQuery({
    queryKey: qk.projectShares(spaceKey),
    queryFn: () => listProjectShares(spaceKey),
    enabled: enabled && parseSpaceKey(spaceKey).kind === 'project',
    select: (shares) => new Set(shares.documents.filter((d) => d.includeChildren).map((d) => d.id)),
  });
}

// The page is refetched before the mutation settles: its share fields are what the
// access popover shows.
function useDocumentShareMutation<TInput, TData>(
  spaceKey: string,
  documentId: number,
  mutationFn: (input: TInput) => Promise<TData>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.document(spaceKey, documentId), exact: true }),
        qc.invalidateQueries({ queryKey: qk.projectShares(spaceKey) }),
      ]),
  });
}

export function useEnableDocumentShare(spaceKey: string, documentId: number) {
  return useDocumentShareMutation(spaceKey, documentId, (options: ShareOptions) =>
    enableDocumentShare(documentId, options),
  );
}

export function useDisableDocumentShare(spaceKey: string, documentId: number) {
  return useDocumentShareMutation(spaceKey, documentId, () => disableDocumentShare(documentId));
}

// One confirmation turns off the links of a page and of its subpages.
export function useDisableDocumentShares(spaceKey: string, documentId: number) {
  return useDocumentShareMutation(spaceKey, documentId, (documentIds: number[]) =>
    Promise.all(documentIds.map((id) => disableDocumentShare(id))),
  );
}

export function useSetDocumentLocked(spaceKey: string | null) {
  return useDocumentMutation(
    spaceKey,
    ({ documentId, version, locked }: { documentId: number; version: number; locked: boolean }) =>
      setDocumentLocked(documentId, version, locked),
  );
}

export function useArchiveDocument(spaceKey: string | null) {
  return useDocumentMutation(
    spaceKey,
    ({ documentId, version }: { documentId: number; version: number }) =>
      archiveDocument(documentId, version),
  );
}

export function useRestoreDocument(spaceKey: string | null) {
  return useDocumentMutation(
    spaceKey,
    ({ documentId, version }: { documentId: number; version: number }) =>
      restoreDocument(documentId, version),
  );
}

export function useSetDocumentFavorite(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, isFavorite }: { documentId: number; isFavorite: boolean }) =>
      setDocumentFavorite(documentId, isFavorite),
    onMutate: async ({ documentId, isFavorite }) => {
      if (!spaceKey) return;
      await qc.cancelQueries({ queryKey: qk.documentLists(spaceKey) });
      await qc.cancelQueries({ queryKey: qk.document(spaceKey, documentId) });
      const previousDocument = qc.getQueryData<ProjectDocument>(qk.document(spaceKey, documentId));
      const previousLists = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentLists(spaceKey),
      });
      qc.setQueryData<ProjectDocument>(qk.document(spaceKey, documentId), (previous) =>
        previous ? { ...previous, isFavorite } : previous,
      );
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentLists(spaceKey) },
        (previous) =>
          previous?.map((item) => (item.id === documentId ? { ...item, isFavorite } : item)),
      );
      return { previousDocument, previousLists };
    },
    onError: (_error, { documentId }, context) => {
      if (!spaceKey || !context) return;
      qc.setQueryData(qk.document(spaceKey, documentId), context.previousDocument);
      for (const [queryKey, data] of context.previousLists) qc.setQueryData(queryKey, data);
    },
    onSettled: (_result, _error, { documentId }) => {
      void qc.invalidateQueries({ queryKey: qk.anyFavorites });
      if (!spaceKey) return;
      void qc.invalidateQueries({ queryKey: qk.document(spaceKey, documentId) });
      invalidateLists(qc, spaceKey);
    },
  });
}

export function useSetDocumentPinned(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, isPinned }: { documentId: number; isPinned: boolean }) =>
      setDocumentPinned(documentId, isPinned),
    onSuccess: (_result, { documentId }) => {
      if (!spaceKey) return;
      void qc.invalidateQueries({ queryKey: qk.document(spaceKey, documentId) });
      invalidateLists(qc, spaceKey);
    },
  });
}

// Moves a pinned page so the pinned pages take the order `order`. The lists show that order at
// once and go back to the one they had when the request fails.
export function useMovePinnedDocument(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, order }: { documentId: number; order: number[] }) =>
      setDocumentPinned(documentId, true, documentPinPlacement(order, documentId)),
    onMutate: async ({ order }) => {
      if (!spaceKey) return { snapshots: [] };
      await qc.cancelQueries({ queryKey: qk.documentLists(spaceKey) });
      const snapshots = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentLists(spaceKey),
      });
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentLists(spaceKey) },
        (previous) => (previous ? applyDocumentPinOrder(previous, order) : previous),
      );
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [queryKey, data] of context?.snapshots ?? []) qc.setQueryData(queryKey, data);
    },
    onSettled: () => {
      if (spaceKey) invalidateLists(qc, spaceKey);
    },
  });
}

// Records the visit when the page opens and again when it is left, so what the viewer saw while
// it was open does not read as unseen next time. Answers what others saved since the last one.
export function useDocumentVisit(documentId: number): DocumentVisit['unseen'] {
  const visit = useQuery({
    // Outside the 'documents' keys: refreshing the pages would record the visit again.
    queryKey: ['document-visit', documentId],
    queryFn: () => visitDocument(documentId),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  // Waiting for the first answer keeps the visit on leaving from racing it.
  const visited = visit.isSuccess;
  useEffect(() => {
    if (!visited) return;
    return () => void visitDocument(documentId).catch(() => undefined);
  }, [visited, documentId]);
  return visit.data?.unseen ?? null;
}

export function useDocumentRevisionsQuery(
  spaceKey: string | null,
  documentId: number | null,
  enabled: boolean,
) {
  return useQuery<ProjectDocumentRevisionSummary[]>({
    queryKey: qk.documentRevisions(spaceKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentRevisions(documentId!),
    enabled: enabled && spaceKey != null && documentId != null,
  });
}

export function useDocumentAssetsQuery(spaceKey: string | null, documentId: number | null) {
  return useQuery<DocumentAsset[]>({
    queryKey: qk.documentAssets(spaceKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentAssets(documentId!),
    enabled: spaceKey != null && documentId != null,
  });
}

export function useUploadDocumentAsset(spaceKey: string | null, documentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadDocumentAsset(documentId!, file),
    onSuccess: (asset) => {
      if (!spaceKey || documentId === null) return;
      qc.setQueryData<DocumentAsset[]>(qk.documentAssets(spaceKey, documentId), (previous) => [
        asset,
        ...(previous ?? []),
      ]);
    },
  });
}

export function useDeleteDocumentAsset(spaceKey: string | null, documentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (publicId: string) => deleteDocumentAsset(documentId!, publicId),
    onSuccess: (_result, publicId) => {
      if (!spaceKey || documentId === null) return;
      qc.setQueryData<DocumentAsset[]>(qk.documentAssets(spaceKey, documentId), (previous) =>
        previous?.filter((asset) => asset.id !== publicId),
      );
    },
  });
}

export function useRestoreDocumentRevision(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      revisionId,
      version,
    }: {
      documentId: number;
      revisionId: number;
      version: number;
    }) => restoreDocumentRevision(documentId, revisionId, version),
    onSuccess: (document) => {
      if (!spaceKey) return;
      cacheDocument(qc, spaceKey, document);
      void qc.invalidateQueries({ queryKey: qk.documentRevisions(spaceKey, document.id) });
    },
  });
}

export function useUpdateDocument(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, patch }: { documentId: number; patch: ProjectDocumentPatch }) =>
      updateDocument(documentId, patch),
    onSuccess: (document) => {
      if (!spaceKey) return;
      const key = qk.document(spaceKey, document.id);
      const current = qc.getQueryData<ProjectDocument>(key);
      if (current && current.version > document.version) return;
      qc.setQueryData<ProjectDocument>(key, document);
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentLists(spaceKey) },
        (previous) =>
          previous?.map((item) =>
            item.id === document.id && item.version <= document.version
              ? summaryOf(document)
              : item,
          ),
      );
      void qc.invalidateQueries({
        queryKey: qk.documentLists(spaceKey),
        predicate: (query) => Boolean(query.queryKey[4]),
      });
    },
  });
}

export function useMoveDocument(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      version,
      parentId,
      position,
      previousSiblingId,
      nextSiblingId,
    }: {
      documentId: number;
      version: number;
      parentId: number | null;
      position: number;
      previousSiblingId: number | null;
      nextSiblingId: number | null;
    }) =>
      updateDocument(documentId, {
        version,
        parentId,
        position,
        previousSiblingId,
        nextSiblingId,
      }),
    onMutate: async (move) => {
      if (!spaceKey) return { snapshots: [] };
      await qc.cancelQueries({ queryKey: qk.documentLists(spaceKey) });
      const snapshots = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentLists(spaceKey),
      });
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentLists(spaceKey) },
        (previous) => (previous ? applyOptimisticDocumentMove(previous, move) : previous),
      );
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [queryKey, data] of context?.snapshots ?? []) qc.setQueryData(queryKey, data);
    },
    onSuccess: (document) => {
      if (!spaceKey) return;
      qc.setQueryData<ProjectDocument>(qk.document(spaceKey, document.id), document);
    },
    onSettled: (_document, error) => {
      // Keep the complete optimistic sibling projection while the canonical
      // list refetches. A failed refetch therefore cannot reintroduce stale
      // sibling positions, while mutation failures still use the snapshot
      // rollback above.
      if (spaceKey && !error) invalidateLists(qc, spaceKey);
    },
  });
}

// Moves a page to other Docs. `target.key` is their space key, the rest how the API names them.
export function useMoveDocumentToSpace(spaceKey: DocumentSpaceKey) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      version,
      target,
      placement,
    }: {
      documentId: number;
      version: number;
      target: DocumentMoveTarget & { key: DocumentSpaceKey };
      placement: DocumentPlacement;
    }) =>
      moveDocument(documentId, {
        version,
        projectId: target.projectId,
        teamId: target.teamId,
        parentId: placement.parentId,
        previousSiblingId: placement.previousSiblingId,
        nextSiblingId: placement.nextSiblingId,
      }),
    onSuccess: (document, { target }) => {
      qc.removeQueries({ queryKey: qk.document(spaceKey, document.id) });
      qc.setQueryData<ProjectDocument>(qk.document(target.key, document.id), document);
      invalidateLists(qc, spaceKey);
      invalidateLists(qc, target.key);
    },
  });
}

// Where a page is now, read when a link to it names Docs the page has left. Read afresh each
// time: the page may have moved again since.
export function useDocumentLocationQuery(documentId: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.documentLocation(documentId),
    queryFn: () => getDocumentLocation(documentId),
    enabled,
    retry: false,
    staleTime: 0,
  });
}

export function useDeleteDocument(spaceKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, version }: { documentId: number; version: number }) =>
      deleteDocument(documentId, version),
    onSuccess: (_result, { documentId }) => {
      if (!spaceKey) return;
      qc.removeQueries({ queryKey: qk.document(spaceKey, documentId) });
      invalidateLists(qc, spaceKey);
    },
  });
}
