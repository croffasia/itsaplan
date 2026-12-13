import { useMemo } from 'react';
import { keepPreviousData, useQueries } from '@tanstack/react-query';
import { useRecentDocumentVisits, type DocumentVisit } from '@/hooks/useDocumentNavigation';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { ProjectDocumentSummary, ProjectDocuments } from '@/lib/api/endpoints/documents';
import type { Project } from '@/lib/api/endpoints/projects';
import { useProjectsQuery } from '@/services/projects.service';
import {
  documentsHomeQuery,
  documentThreadsForYouQuery,
  useProjectsDocumentsQuery,
} from '../services/documents.service';
import { documentHomePinned } from '../utils/documentHome';

export interface WorkspaceDocumentsProject {
  project: Project;
  access: Pick<ProjectDocuments, 'viewer' | 'permissions'>;
}

const NO_VISITS: DocumentVisit[] = [];

// The Docs of every project of the current workspace, or of one of its teams, that the user reads
// pages in, by team and name. One request loads what Docs home and the rail show until a
// project's tree is opened, and fills each project's own query keys with it, so a write or a live
// refresh refetches only that project. A team's page reads the same request as the rail.
export function useDocumentsOfWorkspace(teamRef?: string) {
  const ws = useWorkspaceSlug();
  const projectsQuery = useProjectsQuery();
  const candidates = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .filter((p) => p.workspaceSlug === ws && p.documentsEnabled && !p.archivedAt)
        .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.name.localeCompare(b.name)),
    [projectsQuery.data, ws],
  );
  const shown = useMemo(
    () => (teamRef === undefined ? candidates : candidates.filter((p) => p.teamRef === teamRef)),
    [candidates, teamRef],
  );
  const visits = useRecentDocumentVisits(candidates.map((project) => project.ref));
  // Sorted, so opening a page already among them asks nothing new.
  const openedOf = (ref: string) =>
    (visits.get(ref) ?? NO_VISITS).map((visit) => visit.id).sort((a, b) => a - b);
  const loadAll = useProjectsDocumentsQuery(
    candidates.map(({ id, ref }) => ({ id, ref, opened: openedOf(ref) })),
    projectsQuery.isSuccess,
  );
  const loaded = useMemo(() => {
    const ids = new Set(shown.map((project) => project.id));
    return (loadAll.data ?? []).filter((access) => ids.has(access.id));
  }, [loadAll.data, shown]);

  // The keys the call above filled. They read the cache it left and refetch only when a live
  // refresh or a write invalidates them, or the user opened another page there.
  const shared = { enabled: loadAll.isSuccess, refetchOnMount: false } as const;
  const pages = useQueries({
    queries: loaded.map((p) => ({
      ...shared,
      ...documentsHomeQuery(p, openedOf(p.ref)),
      placeholderData: keepPreviousData,
    })),
    combine: (results) => results.flatMap((query) => query.data ?? []),
  });
  const threads = useQueries({
    queries: loaded.map((p) => ({ ...shared, ...documentThreadsForYouQuery(p.ref) })),
    combine: (results) => results.flatMap((query) => query.data ?? []),
  });

  const data = useMemo(() => {
    const byId = new Map(loaded.map((access) => [access.id, access]));
    const projects: WorkspaceDocumentsProject[] = shown.flatMap((project) => {
      const access = byId.get(project.id);
      return access
        ? [{ project, access: { viewer: access.viewer, permissions: access.permissions } }]
        : [];
    });
    const refs = new Map(projects.map(({ project }) => [project.id, project.ref]));
    // A page moved to another project is in both lists until the old one refetches, and among
    // the visits of both. Ids are unique across projects, so the newest copy is kept.
    const latest = new Map<number, ProjectDocumentSummary>();
    for (const document of pages) {
      const kept = latest.get(document.id);
      if (!kept || document.version > kept.version) latest.set(document.id, document);
    }
    const documents = [...latest.values()];
    const lastVisits = new Map<number, DocumentVisit>();
    const shownVisits = shown.flatMap((project) => visits.get(project.ref) ?? NO_VISITS);
    for (const visit of shownVisits.sort((a, b) => b.at - a.at)) {
      if (!lastVisits.has(visit.id)) lastVisits.set(visit.id, visit);
    }
    return {
      projects,
      documents,
      // Project by project, each in its own order.
      pinned: projects.flatMap(({ project }) =>
        documentHomePinned(documents.filter((document) => document.projectId === project.id)),
      ),
      forYou: [...threads].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
      visits: [...lastVisits.values()],
      refOf: (projectId: number) => refs.get(projectId) ?? '',
    };
  }, [shown, loaded, visits, pages, threads]);

  return {
    ...data,
    loading: projectsQuery.isPending || (loadAll.isPending && loadAll.fetchStatus !== 'idle'),
    failed: projectsQuery.isLoadingError || loadAll.isLoadingError,
    retry: () => void (projectsQuery.isLoadingError ? projectsQuery.refetch() : loadAll.refetch()),
  };
}
