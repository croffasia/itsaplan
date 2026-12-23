'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { parseSpaceKey, type DocumentSpaceKey } from '@/lib/api/endpoints/documents';
import { useTeamsQuery } from '@/services/teams.service';
import {
  documentPath,
  documentsArchivePath,
  documentsPath,
  homeDocumentPath,
  homeDocumentsPath,
  homeTeamDocumentPath,
  homeTeamDocumentsPath,
  homeWorkspaceDocumentPath,
  homeWorkspaceDocumentsPath,
} from '@/utils/paths';
import type { WorkspaceDocumentsSpace } from '../hooks/useDocumentsOfWorkspace';

// Whether Docs runs under the workspace's Home, where a page of any space opens beside the trees
// of all of them, or inside one project. Under Home it holds those spaces.
const HomeDocumentsContext = createContext<WorkspaceDocumentsSpace[] | null>(null);

export function HomeDocumentsProvider({
  spaces,
  children,
}: {
  spaces: WorkspaceDocumentsSpace[];
  children: ReactNode;
}) {
  return <HomeDocumentsContext.Provider value={spaces}>{children}</HomeDocumentsContext.Provider>;
}

// The spaces of the workspace's Docs, where a page can move to. None inside one project.
export function useHomeDocumentSpaces(): WorkspaceDocumentsSpace[] {
  return useContext(HomeDocumentsContext) ?? [];
}

// Where a link to a page or to Docs home leads on this screen. A team's own pages and the
// workspace's open under Home wherever the link is.
export function useDocumentLinks() {
  const ws = useWorkspaceSlug();
  const inHome = useContext(HomeDocumentsContext) !== null;
  const teams = useTeamsQuery().data;
  const teamRef = (teamId: number) =>
    teams?.find((team) => team.id === teamId)?.ref ?? String(teamId);
  const page = (spaceKey: DocumentSpaceKey, documentId: number) => {
    const space = parseSpaceKey(spaceKey);
    if (space.kind === 'team') return homeTeamDocumentPath(ws, teamRef(space.teamId), documentId);
    if (space.kind === 'workspace') return homeWorkspaceDocumentPath(ws, documentId);
    return inHome
      ? homeDocumentPath(ws, space.ref, documentId)
      : documentPath(ws, space.ref, documentId);
  };
  const home = (spaceKey: DocumentSpaceKey) => {
    const space = parseSpaceKey(spaceKey);
    if (space.kind === 'team') return homeTeamDocumentsPath(ws, teamRef(space.teamId));
    if (space.kind === 'workspace') return homeWorkspaceDocumentsPath(ws);
    if (inHome) return homeDocumentsPath(ws);
    return documentsPath(ws, space.ref);
  };
  return {
    inHome,
    page,
    home,
    // The address to send: a project page's own, or Home's for the other spaces.
    shared: (spaceKey: DocumentSpaceKey, documentId: number) => {
      const space = parseSpaceKey(spaceKey);
      return space.kind === 'project'
        ? documentPath(ws, space.ref, documentId)
        : page(spaceKey, documentId);
    },
    // Where the open page leads once it is archived or deleted. Home has no Archived list, so
    // there it leads to Docs home.
    archived: (spaceKey: DocumentSpaceKey) => {
      const space = parseSpaceKey(spaceKey);
      return space.kind === 'project' && !inHome
        ? documentsArchivePath(ws, space.ref)
        : home(spaceKey);
    },
  };
}
