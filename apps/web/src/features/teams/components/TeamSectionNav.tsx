'use client';

import { usePathname } from 'next/navigation';
import {
  Bell,
  BookText,
  Bot,
  Clock3,
  Coins,
  Box,
  GitBranch,
  Info,
  PackageCheck,
  Plug,
  Radio,
  ShieldCheck,
  ShieldQuestionMark,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Team } from '@/lib/api/endpoints/teams';
import { teamSectionPath, type TeamSection } from '@/utils/paths';
import { useTeamQuery } from '@/services/teams.service';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { activeNavItem, type SectionNavItem } from '@/components/common/page/SectionNav';
import { useManagesWorkspace } from '../hooks/useManagesWorkspace';
import TeamsRailSections from './TeamsRailSections';

// The sections of the open team, as the page's last rail, in three groups. The counts come
// with the team list, so each is shown before its section is opened. A section the caller may
// not read is left out.
export default function TeamSectionNav({
  team,
  collapsed,
  onToggleCollapsed,
}: {
  team: Team;
  collapsed: boolean;
  onToggleCollapsed: () => void;
}) {
  const t = useTranslations('teams.sections');
  const tReleases = useTranslations('releases');
  const tNav = useTranslations('nav');
  const tApprovals = useTranslations('approvals.actions');
  const tScreens = useTranslations('meta.screens');
  const pathname = usePathname();
  const permissions = useTeamQuery(team.id).data?.permissions;

  function section(
    id: TeamSection,
    label: string,
    icon: LucideIcon,
    count?: number,
  ): SectionNavItem {
    return {
      id,
      label,
      icon,
      badge: count === undefined ? undefined : String(count),
      href: teamSectionPath(team.workspaceSlug, team.ref, id),
    };
  }

  const runsTeam = team.role === 'owner' || team.role === 'manager';
  const managesWorkspace = useManagesWorkspace(team.workspaceId);
  const top = [
    section('info', t('info.title'), Info),
    section('projects', t('projects.title'), Box, team.projectCount),
    section('releases', tReleases('title'), PackageCheck),
    // The roles are managed by the team's owner and managers, so the section is theirs.
    ...(runsTeam ? [section('roles', t('roles.title'), ShieldCheck, team.roleCount)] : []),
    section('members', t('members.title'), Users, team.memberCount),
  ];
  const ai = [
    ...(permissions?.integrations.read
      ? [section('integrations', t('integrations.title'), Plug, team.integrationCount)]
      : []),
    ...(permissions?.ai_agents.read
      ? [section('ai-agents', t('agents.title'), Bot, team.agentCount)]
      : []),
    ...(permissions?.agent_skills.read
      ? [section('agent-skills', t('agentSkills.title'), BookText, team.skillCount)]
      : []),
    ...(permissions?.agent_tools.read
      ? [
          section('agent-tools', t('agentTools.title'), Wrench, team.toolCount),
          section('approvals', tApprovals('title'), ShieldQuestionMark),
        ]
      : []),
    // The runs of every project, for whoever runs the team or its workspace; everyone else
    // reads them in each project.
    ...(runsTeam || managesWorkspace ? [section('queue', t('queue.title'), Clock3)] : []),
    // Whoever runs the team reads every project there, anyone else the projects where
    // their role grants agent_usage.
    ...(runsTeam || permissions?.agent_usage.read
      ? [section('analytics', t('analytics.title'), Coins)]
      : []),
  ];
  // The notification settings of a team that still has its own are the owner's: nobody else
  // reads or writes them. Any other team follows its workspace.
  const bottom = [
    ...(runsTeam ? [section('git', 'Git', GitBranch)] : []),
    section('mcp', t('mcp.title'), Radio),
    ...(team.role === 'owner' && team.ownNotificationSettings
      ? [section('notifications', t('notifications.title'), Bell)]
      : []),
  ];

  const groups = [
    { key: 'team', label: t('groups.team'), items: top },
    { key: 'ai', label: tNav('aiTeam'), items: ai },
    { key: 'connections', label: t('groups.connections'), items: bottom },
  ];
  const active = activeNavItem(
    groups.flatMap((group) => group.items),
    pathname,
  );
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
