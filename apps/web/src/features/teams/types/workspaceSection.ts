import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

// The subgroups of Settings, in the order its rail lists them.
export const WORKSPACE_SETTINGS_GROUPS = ['workspace', 'integrations', 'access'] as const;

export type WorkspaceSettingsGroup = (typeof WORKSPACE_SETTINGS_GROUPS)[number];

export type WorkspaceSectionGroup = 'overview' | 'ai' | WorkspaceSettingsGroup;

export function isWorkspaceSettingsGroup(
  group: WorkspaceSectionGroup,
): group is WorkspaceSettingsGroup {
  return (WORKSPACE_SETTINGS_GROUPS as readonly string[]).includes(group);
}

// The entries of the menu that open a rail of sections of their own.
export type WorkspaceMenuGroup = 'ai' | 'settings';

export function workspaceMenuGroup(section?: WorkspaceSection): WorkspaceMenuGroup | null {
  if (!section || section.group === 'overview') return null;
  return section.group === 'ai' ? 'ai' : 'settings';
}

// An entry in a workspace's menu, opened at workspacePath(workspaceId, id). The core's
// entries have routes of their own; one the hosted build adds carries its page in
// `Component`. The menu lists the overview entries in their order, AI Team where its
// first section is, and Settings last; AI Team and Settings open their sections in a
// rail of their own, in their order, Settings under its subgroups.
export interface WorkspaceSection {
  id: string;
  label: string;
  icon: LucideIcon;
  group: WorkspaceSectionGroup;
  badge?: string;
  Component?: ComponentType<{ workspaceId: number }>;
}
