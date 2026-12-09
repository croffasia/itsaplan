'use client';

import { MessagesSquare } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import type { WorkspaceSection } from '@/features/teams/types/workspaceSection';
import { useWorkspaceSections as useCoreWorkspaceSections } from '@/ce';
import WorkspaceMattermostPage from './mattermost/WorkspaceMattermostPage';
import WorkspaceAuditLogPage from './audit-log/WorkspaceAuditLogPage';
import WorkspaceAgentBudgetsPage from './agent-budgets/WorkspaceAgentBudgetsPage';
import WorkspaceDashboardPage from './dashboard/WorkspaceDashboardPage';
import proEdition from './proEdition';

const EDITION_PAGES: Record<string, WorkspaceSection['Component']> = {
  dashboard: WorkspaceDashboardPage,
  'agent-budgets': WorkspaceAgentBudgetsPage,
  'audit-log': WorkspaceAuditLogPage,
};

// The core's list, with the edition's pages in place of the previews of them, and the
// edition's own sections after it.
export default function useWorkspaceSections(
  workspace: WorkspaceSummary,
  core: WorkspaceSection[],
): WorkspaceSection[] {
  const t = useTranslations('zuna.mattermost');
  const sections = useCoreWorkspaceSections(workspace, core);
  if (!proEdition) return sections;
  return [
    ...sections.map((section) => {
      const Component = EDITION_PAGES[section.id];
      return Component ? { ...section, Component } : section;
    }),
    {
      id: 'mattermost',
      label: t('title'),
      icon: MessagesSquare,
      group: 'settings' as const,
      Component: WorkspaceMattermostPage,
    },
  ];
}
