import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type DocumentIssueLink,
  type DocumentAsset,
  type IssueDocumentLink,
  type NewProjectDocumentInput,
  type ProjectDocument,
  type ProjectDocumentPatch,
  type ProjectDocumentRevisionSummary,
  type ProjectDocumentSummary,
  listDocumentThreadsForYou,
  listProjectsDocuments,
  searchProjectsDocuments,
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
  moveDocumentToProject,
  restoreDocument,
  setDocumentFavorite,
  setDocumentPinned,
  listDocumentRevisions,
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

function invalidateLists(qc: ReturnType<typeof useQueryClient>, projectKey: string) {
  void qc.invalidateQueries({ queryKey: qk.documentListsForProject(projectKey) });
  void qc.invalidateQueries({ queryKey: qk.projectsDocumentsSearches() });
}

export const documentThreadsForYouQuery = (projectKey: string) => ({
  queryKey: qk.documentsForYou(projectKey),
  queryFn: () => listDocumentThreadsForYou(projectKey),
  staleTime: 30_000,
});

export function useDocumentThreadsForYouQuery(projectKey: string) {
  return useQuery(documentThreadsForYouQuery(projectKey));
}

// A project's pages for the Docs of a workspace's Home, given the pages the user opened there.
export const documentsHomeQuery = (project: { id: number; ref: string }, opened: number[]) => ({
  queryKey: qk.documentsHome(project.ref, opened),
  queryFn: async () => (await listProjectsDocuments([project.id], opened))[0]?.documents ?? [],
  staleTime: 30_000,
});

// What the Docs of a workspace's Home show for several projects, in one request. It fills each
// project's own Home pages and forYou keys, so a write or a live refresh refetches one project
// and optimistic updates reach them. Answers with the projects it loaded and the caller's access.
export function useProjectsDocumentsQuery(
  projects: { id: number; ref: string; opened: number[] }[],
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const ids = projects.map((project) => project.id);
  return useQuery({
    queryKey: qk.projectsDocuments(ids),
    queryFn: async () => {
      if (ids.length === 0) return [];
      const byId = new Map(projects.map((project) => [project.id, project]));
      const loaded = await listProjectsDocuments(
        ids,
        projects.flatMap((project) => project.opened),
      );
      return loaded.flatMap(({ projectId, viewer, permissions, documents, forYou }) => {
        const project = byId.get(projectId);
        if (!project) return [];
        queryClient.setQueryData(documentsHomeQuery(project, project.opened).queryKey, documents);
        queryClient.setQueryData(documentThreadsForYouQuery(project.ref).queryKey, forYou);
        return [{ id: projectId, ref: project.ref, viewer, permissions }];
      });
    },
    enabled,
    staleTime: 30_000,
  });
}

// The live pages of several projects whose title or text matches q.
export function useProjectsDocumentsSearchQuery(projectIds: number[], q: string) {
  return useQuery({
    queryKey: qk.projectsDocumentsSearch(projectIds, q),
    queryFn: () => searchProjectsDocuments(projectIds, q),
    enabled: projectIds.length > 0 && q.length > 0,
  });
}

export function useDocumentQuery(projectKey: string | null, documentId: number | null) {
  return useQuery({
    queryKey: qk.document(projectKey ?? '', documentId ?? 0),
    queryFn: () => getDocument(projectKey!, documentId!),
    enabled: projectKey != null && documentId != null,
    refetchOnMount: 'always',
  });
}

export function useDocumentCommentsQuery(projectKey: string, documentId: number) {
  return useQuery({
    queryKey: qk.documentComments(projectKey, documentId),
    queryFn: () => listDocumentComments(projectKey, documentId),
  });
}

export function useDocumentIssueLinksQuery(
  projectKey: string | null,
  documentId: number | null,
  enabled = true,
) {
  return useQuery<DocumentIssueLink[]>({
    queryKey: qk.documentIssueLinks(projectKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentIssueLinks(projectKey!, documentId!),
    enabled: enabled && projectKey != null && documentId != null,
  });
}

export function useIssueDocumentLinksQuery(
  projectKey: string | null,
  issueId: number | null,
  enabled = true,
) {
  return useQuery<IssueDocumentLink[]>({
    queryKey: qk.issueDocumentLinks(projectKey ?? '', issueId ?? 0),
    queryFn: () => listIssueDocumentLinks(projectKey!, issueId!),
    enabled: enabled && projectKey != null && issueId != null,
  });
}

export function useLinkDocumentIssue(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, issueId }: { documentId: number; issueId: number }) =>
      linkDocumentIssue(projectKey!, documentId, issueId),
    onSuccess: (_link, { documentId, issueId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.documentIssueLinks(projectKey, documentId) });
      void qc.invalidateQueries({ queryKey: qk.issueDocumentLinks(projectKey, issueId) });
    },
  });
}

export function useUnlinkDocumentIssue(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, issueId }: { documentId: number; issueId: number }) =>
      unlinkDocumentIssue(projectKey!, documentId, issueId),
    onSuccess: (_result, { documentId, issueId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.documentIssueLinks(projectKey, documentId) });
      void qc.invalidateQueries({ queryKey: qk.issueDocumentLinks(projectKey, issueId) });
    },
  });
}

export function useInitiativeDocumentLinksQuery(
  projectKey: string | null,
  initiativeId: number | null,
  enabled = true,
) {
  return useQuery<IssueDocumentLink[]>({
    queryKey: qk.initiativeDocumentLinks(projectKey ?? '', initiativeId ?? 0),
    queryFn: () => listInitiativeDocumentLinks(projectKey!, initiativeId!),
    enabled: enabled && projectKey != null && initiativeId != null,
  });
}

export function useInitiativeDocumentLinksAcrossQuery(initiativeId: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.initiativeDocumentLinksAcross(initiativeId),
    queryFn: () => listInitiativeDocumentLinksAcross(initiativeId),
    enabled,
  });
}

export function useLinkDocumentInitiative(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, initiativeId }: { documentId: number; initiativeId: number }) =>
      linkDocumentInitiative(projectKey!, documentId, initiativeId),
    onSuccess: (_link, { initiativeId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.initiativeDocumentLinks(projectKey, initiativeId) });
    },
  });
}

export function useUnlinkDocumentInitiative(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, initiativeId }: { documentId: number; initiativeId: number }) =>
      unlinkDocumentInitiative(projectKey!, documentId, initiativeId),
    onSuccess: (_result, { initiativeId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.initiativeDocumentLinks(projectKey, initiativeId) });
    },
  });
}

export function useCreateDocument(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: NewProjectDocumentInput) => createDocument(projectKey!, input),
    onSuccess: (document) => {
      if (!projectKey) return;
      qc.setQueryData<ProjectDocument>(qk.document(projectKey, document.id), document);
      invalidateLists(qc, projectKey);
    },
  });
}

export function useDuplicateDocument(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      version,
      title,
      parentId,
    }: {
      documentId: number;
      version: number;
      title: string;
      parentId: number | null;
    }) => duplicateDocument(projectKey!, documentId, { version, title, parentId }),
    onSuccess: (document) => {
      if (!projectKey) return;
      qc.setQueryData<ProjectDocument>(qk.document(projectKey, document.id), document);
      invalidateLists(qc, projectKey);
    },
  });
}

function cacheDocument(
  qc: ReturnType<typeof useQueryClient>,
  projectKey: string,
  document: ProjectDocument,
) {
  qc.setQueryData<ProjectDocument>(qk.document(projectKey, document.id), document);
  invalidateLists(qc, projectKey);
}

function useDocumentMutation<TInput>(
  projectKey: string | null,
  mutationFn: (input: TInput) => Promise<ProjectDocument>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (document) => {
      if (!projectKey) return;
      cacheDocument(qc, projectKey, document);
    },
  });
}

export function useSetDocumentAccess(projectKey: string | null) {
  return useDocumentMutation(
    projectKey,
    ({
      documentId,
      version,
      isPrivate,
      memberIds,
    }: {
      documentId: number;
      version: number;
      isPrivate: boolean;
      memberIds?: string[];
    }) => setDocumentAccess(projectKey!, documentId, { version, isPrivate, memberIds }),
  );
}

export function useTransferDocumentOwnership(projectKey: string | null) {
  return useDocumentMutation(
    projectKey,
    ({
      documentId,
      version,
      ownerUserId,
    }: {
      documentId: number;
      version: number;
      ownerUserId: string;
    }) => transferDocumentOwnership(projectKey!, documentId, { version, ownerUserId }),
  );
}

export function useDocumentAccessCandidates(projectKey: string | null) {
  return useQuery({
    queryKey: qk.documentAccessCandidates(projectKey ?? ''),
    queryFn: () => listDocumentAccessCandidates(projectKey!),
    enabled: projectKey != null,
  });
}

// The ids of the pages with a live public link.
export function useSharedDocumentIds(projectKey: string) {
  return useQuery({
    queryKey: qk.projectShares(projectKey),
    queryFn: () => listProjectShares(projectKey),
    select: (shares) => new Set(shares.documents.map((d) => d.id)),
  });
}

// The ids of the pages whose live public link also opens their subpages.
export function useDocumentsSharedWithSubpages(projectKey: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.projectShares(projectKey),
    queryFn: () => listProjectShares(projectKey),
    enabled,
    select: (shares) => new Set(shares.documents.filter((d) => d.includeChildren).map((d) => d.id)),
  });
}

// The page is refetched before the mutation settles: its share fields are what the
// access popover shows.
function useDocumentShareMutation<TInput, TData>(
  projectKey: string,
  documentId: number,
  mutationFn: (input: TInput) => Promise<TData>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.document(projectKey, documentId), exact: true }),
        qc.invalidateQueries({ queryKey: qk.projectShares(projectKey) }),
      ]),
  });
}

export function useEnableDocumentShare(projectKey: string, documentId: number) {
  return useDocumentShareMutation(projectKey, documentId, (options: ShareOptions) =>
    enableDocumentShare(documentId, options),
  );
}

export function useDisableDocumentShare(projectKey: string, documentId: number) {
  return useDocumentShareMutation(projectKey, documentId, () => disableDocumentShare(documentId));
}

export function useSetDocumentLocked(projectKey: string | null) {
  return useDocumentMutation(
    projectKey,
    ({ documentId, version, locked }: { documentId: number; version: number; locked: boolean }) =>
      setDocumentLocked(projectKey!, documentId, version, locked),
  );
}

export function useArchiveDocument(projectKey: string | null) {
  return useDocumentMutation(
    projectKey,
    ({ documentId, version }: { documentId: number; version: number }) =>
      archiveDocument(projectKey!, documentId, version),
  );
}

export function useRestoreDocument(projectKey: string | null) {
  return useDocumentMutation(
    projectKey,
    ({ documentId, version }: { documentId: number; version: number }) =>
      restoreDocument(projectKey!, documentId, version),
  );
}

export function useSetDocumentFavorite(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, isFavorite }: { documentId: number; isFavorite: boolean }) =>
      setDocumentFavorite(projectKey!, documentId, isFavorite),
    onMutate: async ({ documentId, isFavorite }) => {
      if (!projectKey) return;
      await qc.cancelQueries({ queryKey: qk.documentListsForProject(projectKey) });
      await qc.cancelQueries({ queryKey: qk.document(projectKey, documentId) });
      const previousDocument = qc.getQueryData<ProjectDocument>(
        qk.document(projectKey, documentId),
      );
      const previousLists = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentListsForProject(projectKey),
      });
      qc.setQueryData<ProjectDocument>(qk.document(projectKey, documentId), (previous) =>
        previous ? { ...previous, isFavorite } : previous,
      );
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentListsForProject(projectKey) },
        (previous) =>
          previous?.map((item) => (item.id === documentId ? { ...item, isFavorite } : item)),
      );
      return { previousDocument, previousLists };
    },
    onError: (_error, { documentId }, context) => {
      if (!projectKey || !context) return;
      qc.setQueryData(qk.document(projectKey, documentId), context.previousDocument);
      for (const [queryKey, data] of context.previousLists) qc.setQueryData(queryKey, data);
    },
    onSettled: (_result, _error, { documentId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.document(projectKey, documentId) });
      invalidateLists(qc, projectKey);
    },
  });
}

export function useSetDocumentPinned(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, isPinned }: { documentId: number; isPinned: boolean }) =>
      setDocumentPinned(projectKey!, documentId, isPinned),
    onSuccess: (_result, { documentId }) => {
      if (!projectKey) return;
      void qc.invalidateQueries({ queryKey: qk.document(projectKey, documentId) });
      invalidateLists(qc, projectKey);
    },
  });
}

// Moves a pinned page so the pinned pages take the order `order`. The lists show that order at
// once and go back to the one they had when the request fails.
export function useMovePinnedDocument(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, order }: { documentId: number; order: number[] }) =>
      setDocumentPinned(projectKey!, documentId, true, documentPinPlacement(order, documentId)),
    onMutate: async ({ order }) => {
      if (!projectKey) return { snapshots: [] };
      await qc.cancelQueries({ queryKey: qk.documentListsForProject(projectKey) });
      const snapshots = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentListsForProject(projectKey),
      });
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentListsForProject(projectKey) },
        (previous) => (previous ? applyDocumentPinOrder(previous, order) : previous),
      );
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [queryKey, data] of context?.snapshots ?? []) qc.setQueryData(queryKey, data);
    },
    onSettled: () => {
      if (projectKey) invalidateLists(qc, projectKey);
    },
  });
}

export function useDocumentRevisionsQuery(
  projectKey: string | null,
  documentId: number | null,
  enabled: boolean,
) {
  return useQuery<ProjectDocumentRevisionSummary[]>({
    queryKey: qk.documentRevisions(projectKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentRevisions(projectKey!, documentId!),
    enabled: enabled && projectKey != null && documentId != null,
  });
}

export function useDocumentAssetsQuery(projectKey: string | null, documentId: number | null) {
  return useQuery<DocumentAsset[]>({
    queryKey: qk.documentAssets(projectKey ?? '', documentId ?? 0),
    queryFn: () => listDocumentAssets(projectKey!, documentId!),
    enabled: projectKey != null && documentId != null,
  });
}

export function useUploadDocumentAsset(projectKey: string | null, documentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => uploadDocumentAsset(projectKey!, documentId!, file),
    onSuccess: (asset) => {
      if (!projectKey || documentId === null) return;
      qc.setQueryData<DocumentAsset[]>(qk.documentAssets(projectKey, documentId), (previous) => [
        asset,
        ...(previous ?? []),
      ]);
    },
  });
}

export function useDeleteDocumentAsset(projectKey: string | null, documentId: number | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (publicId: string) => deleteDocumentAsset(projectKey!, documentId!, publicId),
    onSuccess: (_result, publicId) => {
      if (!projectKey || documentId === null) return;
      qc.setQueryData<DocumentAsset[]>(qk.documentAssets(projectKey, documentId), (previous) =>
        previous?.filter((asset) => asset.id !== publicId),
      );
    },
  });
}

export function useRestoreDocumentRevision(projectKey: string | null) {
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
    }) => restoreDocumentRevision(projectKey!, documentId, revisionId, version),
    onSuccess: (document) => {
      if (!projectKey) return;
      cacheDocument(qc, projectKey, document);
      void qc.invalidateQueries({ queryKey: qk.documentRevisions(projectKey, document.id) });
    },
  });
}

export function useUpdateDocument(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, patch }: { documentId: number; patch: ProjectDocumentPatch }) =>
      updateDocument(projectKey!, documentId, patch),
    onSuccess: (document) => {
      if (!projectKey) return;
      qc.setQueryData<ProjectDocument>(qk.document(projectKey, document.id), document);
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentListsForProject(projectKey) },
        (previous) =>
          previous?.map((item) => (item.id === document.id ? summaryOf(document) : item)),
      );
      void qc.invalidateQueries({
        queryKey: qk.documentListsForProject(projectKey),
        predicate: (query) => Boolean(query.queryKey[4]),
      });
    },
  });
}

export function useMoveDocument(projectKey: string | null) {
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
      updateDocument(projectKey!, documentId, {
        version,
        parentId,
        position,
        previousSiblingId,
        nextSiblingId,
      }),
    onMutate: async (move) => {
      if (!projectKey) return { snapshots: [] };
      await qc.cancelQueries({ queryKey: qk.documentListsForProject(projectKey) });
      const snapshots = qc.getQueriesData<ProjectDocumentSummary[]>({
        queryKey: qk.documentListsForProject(projectKey),
      });
      qc.setQueriesData<ProjectDocumentSummary[]>(
        { queryKey: qk.documentListsForProject(projectKey) },
        (previous) => (previous ? applyOptimisticDocumentMove(previous, move) : previous),
      );
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [queryKey, data] of context?.snapshots ?? []) qc.setQueryData(queryKey, data);
    },
    onSuccess: (document) => {
      if (!projectKey) return;
      qc.setQueryData<ProjectDocument>(qk.document(projectKey, document.id), document);
    },
    onSettled: (_document, error) => {
      // Keep the complete optimistic sibling projection while the canonical
      // list refetches. A failed refetch therefore cannot reintroduce stale
      // sibling positions, while mutation failures still use the snapshot
      // rollback above.
      if (projectKey && !error) invalidateLists(qc, projectKey);
    },
  });
}

export function useMoveDocumentToProject(projectKey: string) {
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
      target: { id: number; ref: string };
      placement: DocumentPlacement;
    }) =>
      moveDocumentToProject(projectKey, documentId, {
        version,
        projectId: target.id,
        parentId: placement.parentId,
        previousSiblingId: placement.previousSiblingId,
        nextSiblingId: placement.nextSiblingId,
      }),
    onSuccess: (document, { target }) => {
      qc.removeQueries({ queryKey: qk.document(projectKey, document.id) });
      qc.setQueryData<ProjectDocument>(qk.document(target.ref, document.id), document);
      invalidateLists(qc, projectKey);
      invalidateLists(qc, target.ref);
    },
  });
}

// The project a page is in now, read when a link to it names a project the page has left. Read
// afresh each time: the page may have moved again since.
export function useDocumentLocationQuery(documentId: number, enabled: boolean) {
  return useQuery({
    queryKey: qk.documentLocation(documentId),
    queryFn: () => getDocumentLocation(documentId),
    enabled,
    retry: false,
    staleTime: 0,
  });
}

export function useDeleteDocument(projectKey: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, version }: { documentId: number; version: number }) =>
      deleteDocument(projectKey!, documentId, version),
    onSuccess: (_result, { documentId }) => {
      if (!projectKey) return;
      qc.removeQueries({ queryKey: qk.document(projectKey, documentId) });
      invalidateLists(qc, projectKey);
    },
  });
}
