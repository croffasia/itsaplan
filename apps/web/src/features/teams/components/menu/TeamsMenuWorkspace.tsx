'use client';

import type { ComponentProps } from 'react';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import { workspaceMenuGroup, type WorkspaceMenuGroup } from '../../types/workspaceSection';
import TeamsPageList from '../TeamsPageList';
import WorkspaceGroupSections from '../workspace/WorkspaceGroupSections';
import TeamsMenuBack from './TeamsMenuBack';

// A workspace the account manages, in TeamsMenu: the sections of AI Team or Settings, or the
// menu they are opened from. Without a `group` it is the one the path is in.
export default function TeamsMenuWorkspace({
  workspace,
  group,
  onOpenGroup,
  ...list
}: Omit<ComponentProps<typeof TeamsPageList>, 'onOpenGroup'> & {
  workspace: WorkspaceSummary;
  group?: WorkspaceMenuGroup | null;
  onOpenGroup: (group: WorkspaceMenuGroup | null) => void;
}) {
  const routeGroup = workspaceMenuGroup(useWorkspaceSectionLinks(workspace).active);
  const shown = group === undefined ? routeGroup : group;

  return shown ? (
    <>
      <TeamsMenuBack label={workspace.name} onBack={() => onOpenGroup(null)} />
      <WorkspaceGroupSections workspace={workspace} group={shown} />
    </>
  ) : (
    <>
      <TeamsMenuBack />
      <TeamsPageList workspace={workspace} onOpenGroup={onOpenGroup} {...list} />
    </>
  );
}
