'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { TeamMember } from '@/lib/api/endpoints/teams';
import { useTeamRoleOptionsQuery } from '@/services/roles.service';
import { useTeamMemberProjectsQuery } from '@/services/teams.service';
import { formatDate } from '@/utils/dates';
import LoadFailed from '@/components/common/page/LoadFailed';
import RolePanel from '@/components/common/permissions/RolePanel';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import TeamMemberPanelFact from './TeamMemberPanelFact';
import TeamMemberPanelTitle from './TeamMemberPanelTitle';
import TeamMemberProjectRow from './TeamMemberProjectRow';
import TeamMemberProjectsAdd from './TeamMemberProjectsAdd';
import TeamMemberRoleControl from './TeamMemberRoleControl';

// Opened by an owner or a manager of the team, who set the roles in every project it owns.
export default function TeamMemberPanel({
  teamId,
  teamName,
  member,
  viewerRole,
  self,
  isLastOwner,
  onClose,
}: {
  teamId: number;
  teamName?: string;
  member: TeamMember;
  viewerRole: TeamMember['role'];
  self: boolean;
  isLastOwner?: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('teams');
  const projectsQuery = useTeamMemberProjectsQuery(teamId, member.userId);
  const roles = useTeamRoleOptionsQuery(teamId).data ?? [];

  const projects = projectsQuery.data ?? [];
  const joined = projects.filter((project) => project.membership !== null);
  const available = projects.filter(
    (project) => project.membership === null && project.archivedAt === null,
  );

  let content: ReactNode;
  if (projectsQuery.isPending) {
    content = <ListSkeleton rows={4} rowClassName="h-10" />;
  } else if (projectsQuery.isLoadingError) {
    content = <LoadFailed onRetry={() => void projectsQuery.refetch()} />;
  } else {
    content = (
      <div>
        {joined.length === 0 && (
          <p className="pb-2 text-sm text-muted-foreground">{t('memberProjects.emptyTitle')}</p>
        )}
        <ul>
          {joined.map((project) => (
            <TeamMemberProjectRow
              key={project.id}
              project={project}
              member={member}
              roles={roles}
              self={self}
            />
          ))}
        </ul>
        {available.length > 0 && (
          <TeamMemberProjectsAdd userId={member.userId} projects={available} roles={roles} />
        )}
      </div>
    );
  }

  return (
    <RolePanel title={<TeamMemberPanelTitle member={member} />} onClose={onClose}>
      <div>
        {teamName && (
          <h3 className="mb-2 truncate text-sm font-semibold" dir="auto">
            {teamName}
          </h3>
        )}
        <TeamMemberPanelFact label={t('invite.roleLabel')}>
          <TeamMemberRoleControl
            teamId={teamId}
            member={member}
            viewerRole={viewerRole}
            self={self}
            isLastOwner={isLastOwner}
            borderless
          />
        </TeamMemberPanelFact>
        <TeamMemberPanelFact label={t('columns.joined')}>
          {formatDate(member.joinedAt)}
        </TeamMemberPanelFact>
      </div>
      <section className="-mx-6 space-y-2 border-t px-6 pt-5">
        <div className="flex items-baseline gap-2">
          <h3 className="text-sm font-semibold">{t('memberProjects.title')}</h3>
          {joined.length > 0 && (
            <span className="text-sm text-muted-foreground">{joined.length}</span>
          )}
        </div>
        {(member.role === 'owner' || member.role === 'manager') && (
          <p className="text-xs text-muted-foreground">{t(`memberProjects.rank.${member.role}`)}</p>
        )}
        {content}
      </section>
    </RolePanel>
  );
}
