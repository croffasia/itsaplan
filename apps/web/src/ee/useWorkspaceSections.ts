'use client';

import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceSection } from '@/features/teams/types/workspaceSection';
import { useWorkspaceSections as useCoreWorkspaceSections } from '@/ce';
import WorkspaceDashboardPage from './dashboard/WorkspaceDashboardPage';
import proEdition from './proEdition';

// The core's list, with the edition's pages in place of the previews of them.
export default function useWorkspaceSections(
  workspace: WorkspaceSummary,
  core: WorkspaceSection[],
): WorkspaceSection[] {
  const sections = useCoreWorkspaceSections(workspace, core);
  if (!proEdition) return sections;
  return sections.map((section) =>
    section.id === 'dashboard' ? { ...section, Component: WorkspaceDashboardPage } : section,
  );
}
