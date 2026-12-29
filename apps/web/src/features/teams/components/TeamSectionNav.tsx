'use client';

import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useTeamSections } from '../hooks/useTeamSections';
import TeamsRailSections from './TeamsRailSections';

// The sections of a team, as the page's last rail or in TeamsMenu.
export default function TeamSectionNav({
  team,
  collapsed,
  onToggleCollapsed,
}: {
  team: Team;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const tScreens = useTranslations('meta.screens');
  const { groups, active } = useTeamSections(team);
  useDocumentTitle(titlePath(team.name, tScreens('teamSettings'), active?.label));

  return (
    <TeamsRailSections
      title={team.name}
      groups={groups}
      activeId={active?.id ?? null}
      collapsed={collapsed}
      onToggleCollapsed={onToggleCollapsed}
    />
  );
}
