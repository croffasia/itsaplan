'use client';

import { useTranslations } from 'next-intl';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import TeamsPageRail from '../TeamsPageRail';
import TeamsRailSections, { type TeamsRailGroup } from '../TeamsRailSections';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import { WORKSPACE_SETTINGS_GROUPS } from '../../types/workspaceSection';

// The sections of AI Team or Settings, as the page's last rail while one of them is open,
// those of Settings under their subgroups. It collapses to its icons as a team's section
// rail does.
export default function WorkspaceGroupRail({
  workspace,
  collapsed,
  onToggleCollapsed,
}: {
  workspace: WorkspaceSummary;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const t = useTranslations('teams.workspace');
  const tNav = useTranslations('nav');
  const { sections, active } = useWorkspaceSectionLinks(workspace);
  if (!active || active.group === 'overview') return null;

  const ai = active.group === 'ai';
  const groups: TeamsRailGroup[] = ai
    ? [{ key: 'ai', items: sections.filter((section) => section.group === 'ai') }]
    : WORKSPACE_SETTINGS_GROUPS.map((group) => ({
        key: group,
        label: t(`settingsGroups.${group}`),
        items: sections.filter((section) => section.group === group),
      }));

  return (
    <TeamsPageRail className={collapsed ? 'lg:w-14' : 'lg:w-60'}>
      <TeamsRailSections
        title={ai ? tNav('aiTeam') : t('settingsGroup')}
        groups={groups}
        activeId={active.id}
        collapsed={collapsed}
        onToggleCollapsed={onToggleCollapsed}
      />
    </TeamsPageRail>
  );
}
