'use client';

import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceSection } from '@/features/teams/types/workspaceSection';
import { useWorkspaceSections as useCoreWorkspaceSections } from '@/ce';
import WorkspaceAuditLogPage from './audit-log/WorkspaceAuditLogPage';
import WorkspaceAgentBudgetsPage from './agent-budgets/WorkspaceAgentBudgetsPage';
import WorkspaceDashboardPage from './dashboard/WorkspaceDashboardPage';
import proEdition from './proEdition';

const EDITION_PAGES: Record<string, WorkspaceSection['Component']> = {
  dashboard: WorkspaceDashboardPage,
  'agent-budgets': WorkspaceAgentBudgetsPage,
  'audit-log': WorkspaceAuditLogPage,
};

// The core's list, with the edition's pages in place of the previews of them.
export default function useWorkspaceSections(
  workspace: WorkspaceSummary,
  core: WorkspaceSection[],
): WorkspaceSection[] {
  const sections = useCoreWorkspaceSections(workspace, core);
  if (!proEdition) return sections;
  return sections.map((section) => {
    const Component = EDITION_PAGES[section.id];
    return Component ? { ...section, Component } : section;
  });
}
