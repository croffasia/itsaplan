'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { DocumentSpaceKey } from '@/lib/api/endpoints/documents';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';

export interface DocumentsSpacePerson {
  userId: string;
  name: string;
  image: string | null;
  kind: 'member' | 'agent';
}

// The Docs a screen shows: a project's, a team's own or the workspace's. `people` are those who
// read them, by whom authors and owners are named; `access` is the caller's rights there, in the
// shape a project's has.
export interface DocumentsSpace {
  key: DocumentSpaceKey;
  kind: 'project' | 'team' | 'workspace';
  name: string;
  workspaceId: number;
  teamId: number | null;
  projectId: number | null;
  access: Pick<ProjectScaffold, 'viewer' | 'permissions'> | null;
  people: DocumentsSpacePerson[];
  sharingEnabled: boolean;
}

const DocumentSpaceContext = createContext<DocumentsSpace | null>(null);

export function DocumentSpaceProvider({
  space,
  children,
}: {
  space: DocumentsSpace | null;
  children: ReactNode;
}) {
  return <DocumentSpaceContext.Provider value={space}>{children}</DocumentSpaceContext.Provider>;
}

// The space of the open screen. Null while it loads and on a screen of several spaces.
export function useDocumentSpace(): DocumentsSpace | null {
  return useContext(DocumentSpaceContext);
}
