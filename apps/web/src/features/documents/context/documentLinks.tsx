'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import {
  documentPath,
  documentsArchivePath,
  documentsPath,
  homeDocumentPath,
  homeDocumentsPath,
} from '@/utils/paths';
import type { WorkspaceDocumentsProject } from '../hooks/useDocumentsOfWorkspace';

// Whether Docs runs under the workspace's Home, where a page of any project opens beside the
// trees of all of them, or inside one project. Under Home it holds those projects.
const HomeDocumentsContext = createContext<WorkspaceDocumentsProject[] | null>(null);

export function HomeDocumentsProvider({
  projects,
  children,
}: {
  projects: WorkspaceDocumentsProject[];
  children: ReactNode;
}) {
  return <HomeDocumentsContext.Provider value={projects}>{children}</HomeDocumentsContext.Provider>;
}

// The projects of the workspace's Docs, where a page can move to. None inside one project.
export function useHomeDocumentProjects(): WorkspaceDocumentsProject[] {
  return useContext(HomeDocumentsContext) ?? [];
}

// Where a link to a page or to Docs home leads on this screen. A link the user copies to send
// is the project's own address, documentPath, wherever it is copied.
export function useDocumentLinks() {
  const ws = useWorkspaceSlug();
  const inHome = useContext(HomeDocumentsContext) !== null;
  return {
    inHome,
    page: (projectKey: string, documentId: number) =>
      inHome
        ? homeDocumentPath(ws, projectKey, documentId)
        : documentPath(ws, projectKey, documentId),
    home: (projectKey: string) => (inHome ? homeDocumentsPath(ws) : documentsPath(ws, projectKey)),
    // Where the open page leads once it is archived or deleted. Home has no Archived list, so
    // there it leads to Docs home.
    archived: (projectKey: string) =>
      inHome ? homeDocumentsPath(ws) : documentsArchivePath(ws, projectKey),
  };
}
