'use client';

import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import TeamsRailSections, { type TeamsRailGroup } from '../TeamsRailSections';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import { WORKSPACE_SETTINGS_GROUPS, type WorkspaceMenuGroup } from '../../types/workspaceSection';

// The sections of AI Team or Settings, those of Settings under their subgroups.
export default function WorkspaceGroupSections({
  workspace,
  group,
  collapsed,
  onToggleCollapsed,
}: {
  workspace: WorkspaceSummary;
  group: WorkspaceMenuGroup;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const t = useTranslations('teams.workspace');
  const tNav = useTranslations('nav');
  const { sections, active } = useWorkspaceSectionLinks(workspace);
  const ai = group === 'ai';
  const groups: TeamsRailGroup[] = ai
    ? [{ key: 'ai', items: sections.filter((section) => section.group === 'ai') }]
    : WORKSPACE_SETTINGS_GROUPS.map((key) => ({
        key,
        label: t(`settingsGroups.${key}`),
        items: sections.filter((section) => section.group === key),
      }));

  return (
    <TeamsRailSections
      title={ai ? tNav('aiTeam') : t('settingsGroup')}
      groups={groups}
      activeId={active?.id ?? null}
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
    />
  );
}
