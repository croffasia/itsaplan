'use client';

import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import TeamsPageRail from '../TeamsPageRail';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import { workspaceMenuGroup } from '../../types/workspaceSection';
import WorkspaceGroupSections from './WorkspaceGroupSections';

// The sections of AI Team or Settings, as the page's last rail while one of them is open. It
// collapses to its icons as a team's section rail does.
export default function WorkspaceGroupRail({
  workspace,
  collapsed,
  onToggleCollapsed,
}: {
  workspace: WorkspaceSummary;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const group = workspaceMenuGroup(useWorkspaceSectionLinks(workspace).active);
  if (!group) return null;

  return (
    <TeamsPageRail className={collapsed ? 'w-14' : 'w-60'}>
      <WorkspaceGroupSections
        workspace={workspace}
        group={group}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
    </TeamsPageRail>
  );
}
