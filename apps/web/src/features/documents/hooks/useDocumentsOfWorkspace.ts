import { useMemo } from 'react';
import { keepPreviousData, useQueries } from '@tanstack/react-query';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useRecentDocumentVisits, type DocumentVisit } from '@/hooks/useDocumentNavigation';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import {
  spaceKeyOf,
  teamSpaceKey,
  workspaceSpaceKey,
  type DocumentSpace,
  type DocumentSpaceKey,
  type ProjectDocumentSummary,
} from '@/lib/api/endpoints/documents';
import type { Project, ProjectScaffold } from '@/lib/api/endpoints/projects';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import {
  documentsHomeQuery,
  documentThreadsForYouQuery,
  useWorkspaceDocumentsQuery,
  type HomeSpace,
} from '../services/documents.service';
import { documentHomePinned } from '../utils/documentHome';
import { spaceAccessOf } from '../utils/documentSpace';

export type DocumentsAccess = Pick<ProjectScaffold, 'viewer' | 'permissions'>;

// Docs of the workspace's Home: the workspace's own, a team's own, or a project's.
export interface WorkspaceDocumentsSpace {
  key: DocumentSpaceKey;
  kind: 'workspace' | 'team' | 'project';
  name: string;
  // The avatar of the workspace or the team whose own pages these are.
  image: string | null;
  workspaceId: number;
  teamId: number | null;
  teamRef: string | null;
  teamName: string | null;
  teamImage: string | null;
  project: Project | null;
  access: DocumentsAccess;
  // It holds a page the user sees, as the workspace's request found.
  hasPages: boolean;
}

const NO_VISITS: DocumentVisit[] = [];

// The Docs of the current workspace that the user reads: the workspace's own, then each team's own
// followed by its projects', by name. `teamRef` leaves one team's, `ownOnly` the workspace's own.
// One request loads what Docs home and the rail show until a tree is opened, and fills each space's
// own query keys with it, so a write or a live refresh refetches only that space. Every Docs home
// reads the same request as the rail.
export function useDocumentsOfWorkspace({
  teamRef,
  ownOnly = false,
}: { teamRef?: string; ownOnly?: boolean } = {}) {
  const ws = useWorkspaceSlug();
  const workspace = useCurrentWorkspace();
  const projectsQuery = useProjectsQuery();
  const teamsQuery = useTeamsQuery();
  const candidates = useMemo(
    () =>
      (projectsQuery.data ?? [])
        .filter((p) => p.workspaceSlug === ws && p.documentsEnabled && !p.archivedAt)
        .sort((a, b) => a.teamName.localeCompare(b.teamName) || a.name.localeCompare(b.name)),
    [projectsQuery.data, ws],
  );
  const teams = useMemo(
    () => (teamsQuery.data ?? []).filter((team) => team.workspaceSlug === ws),
    [teamsQuery.data, ws],
  );
  const refs = useMemo(() => new Map(candidates.map((p) => [p.id, p.ref])), [candidates]);
  const keyOf = useMemo(
    () => (space: DocumentSpace) => spaceKeyOf(space, (projectId) => refs.get(projectId) ?? ''),
    [refs],
  );
  const keys = [
    ...(workspace ? [workspaceSpaceKey(workspace.id)] : []),
    ...teams.map((team) => teamSpaceKey(team.id)),
    ...candidates.map((project) => project.ref),
  ];
  const visits = useRecentDocumentVisits(keys);
  // Sorted, so opening a page already among them asks nothing new.
  const openedOf = (key: DocumentSpaceKey) =>
    (visits.get(key) ?? NO_VISITS).map((visit) => visit.id).sort((a, b) => a - b);
  const loadAll = useWorkspaceDocumentsQuery(
    workspace?.id ?? null,
    candidates,
    openedOf,
    keys.flatMap(openedOf),
    projectsQuery.isSuccess && teamsQuery.isSuccess,
  );

  const spaces = useMemo(() => {
    const loaded = new Map((loadAll.data ?? []).map((one) => [one.key, one]));
    const teamById = new Map(teams.map((team) => [team.id, team]));
    const all: WorkspaceDocumentsSpace[] = [];
    const own = workspace && loaded.get(workspaceSpaceKey(workspace.id));
    if (workspace && own && teamRef === undefined) {
      all.push({
        key: own.key,
        kind: 'workspace',
        name: workspace.name,
        image: workspace.image,
        workspaceId: workspace.id,
        teamId: null,
        teamRef: null,
        teamName: null,
        teamImage: null,
        project: null,
        access: spaceAccessOf(own.rights, own.manage),
        hasPages: own.hasPages,
      });
    }
    if (ownOnly) return all;
    const teamIds = [
      ...new Set([...teams.map((team) => team.id), ...candidates.map((p) => p.teamId)]),
    ];
    const ordered = teamIds
      .map((id) => ({ id, team: teamById.get(id) }))
      .sort((a, b) =>
        (a.team?.name ?? teamNameOf(candidates, a.id)).localeCompare(
          b.team?.name ?? teamNameOf(candidates, b.id),
        ),
      );
    for (const { id, team } of ordered) {
      const inTeam = candidates.find((p) => p.teamId === id);
      const ref = team?.ref ?? inTeam?.teamRef ?? '';
      if (teamRef !== undefined && ref !== teamRef && String(id) !== teamRef) continue;
      const name = team?.name ?? teamNameOf(candidates, id);
      const teamImage = team?.image ?? inTeam?.teamImage ?? null;
      const teamOwn = loaded.get(teamSpaceKey(id));
      if (teamOwn) {
        all.push({
          key: teamOwn.key,
          kind: 'team',
          name,
          image: teamImage,
          workspaceId: teamOwn.workspaceId,
          teamId: id,
          teamRef: ref,
          teamName: name,
          teamImage,
          project: null,
          access: spaceAccessOf(teamOwn.rights, teamOwn.manage),
          hasPages: teamOwn.hasPages,
        });
      }
      for (const project of candidates.filter((p) => p.teamId === id)) {
        const access = loaded.get(project.ref);
        if (!access?.viewer || !access.permissions) continue;
        all.push({
          key: project.ref,
          kind: 'project',
          name: project.name,
          image: null,
          workspaceId: access.workspaceId,
          teamId: id,
          teamRef: ref,
          teamName: name,
          teamImage,
          project,
          access: { viewer: access.viewer, permissions: access.permissions },
          hasPages: access.hasPages,
        });
      }
    }
    return all;
  }, [loadAll.data, teams, candidates, workspace, teamRef, ownOnly]);

  // The keys the call above filled. They read the cache it left and refetch only when a live
  // refresh or a write invalidates them, or the user opened another page there.
  const shared = { enabled: loadAll.isSuccess, refetchOnMount: false } as const;
  const pages = useQueries({
    queries: spaces.map((space) => ({
      ...shared,
      ...documentsHomeQuery(homeSpaceOf(space), openedOf(space.key)),
      placeholderData: keepPreviousData,
    })),
    combine: (results) => results.flatMap((query) => query.data ?? []),
  });
  const threads = useQueries({
    queries: spaces.map((space) => ({
      ...shared,
      ...documentThreadsForYouQuery(homeSpaceOf(space)),
    })),
    combine: (results) => results.flatMap((query) => query.data ?? []),
  });

  const data = useMemo(() => {
    // A page moved to other Docs is in both lists until the old one refetches, and among the
    // visits of both. Ids are unique across spaces, so the newest copy is kept.
    const latest = new Map<number, ProjectDocumentSummary>();
    for (const document of pages) {
      const kept = latest.get(document.id);
      if (!kept || document.version > kept.version) latest.set(document.id, document);
    }
    const documents = [...latest.values()];
    // A space's own list refetches after a write there, so a first page counts at once.
    const filled = new Set([
      ...spaces.filter((space) => space.hasPages).map((space) => space.key),
      ...documents.map(keyOf),
    ]);
    const lastVisits = new Map<number, DocumentVisit>();
    const shownVisits = spaces.flatMap((space) => visits.get(space.key) ?? NO_VISITS);
    for (const visit of shownVisits.sort((a, b) => b.at - a.at)) {
      if (!lastVisits.has(visit.id)) lastVisits.set(visit.id, visit);
    }
    return {
      spaces,
      documents,
      // Space by space, each in its own order.
      pinned: spaces.flatMap((space) =>
        documentHomePinned(documents.filter((document) => keyOf(document) === space.key)),
      ),
      filled,
      forYou: [...threads].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
      visits: [...lastVisits.values()],
      keyOf,
    };
  }, [spaces, visits, pages, threads, keyOf]);

  return {
    ...data,
    loading:
      projectsQuery.isPending ||
      teamsQuery.isPending ||
      (loadAll.isPending && loadAll.fetchStatus !== 'idle'),
    failed: projectsQuery.isLoadingError || teamsQuery.isLoadingError || loadAll.isLoadingError,
    retry: () => {
      if (projectsQuery.isLoadingError) void projectsQuery.refetch();
      else if (teamsQuery.isLoadingError) void teamsQuery.refetch();
      else void loadAll.refetch();
    },
  };
}

function teamNameOf(projects: Project[], teamId: number): string {
  return projects.find((project) => project.teamId === teamId)?.teamName ?? '';
}

function homeSpaceOf(space: WorkspaceDocumentsSpace): HomeSpace {
  return { key: space.key, workspaceId: space.workspaceId, projectId: space.project?.id ?? null };
}
