'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useTeam, useTeamQuery } from '@/services/teams.service';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { SkillCreateDialog } from './SkillCreateDialog';
import TeamAgentSkills from './TeamAgentSkills';

// The skill library of a team: the SKILL.md documents its projects' internal agents
// load on demand, shared by every one of them.
export default function TeamAgentSkillsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.agent_skills;
  const hasSkills = !!useTeam(teamId)?.skillCount;
  const [creating, setCreating] = useState(false);
  const onCreate = permissions?.create ? () => setCreating(true) : undefined;
  const header = {
    title: t('sections.agentSkills.title'),
    description: t('sections.agentSkills.description'),
    wide: true,
  };

  return (
    <>
      {team && permissions?.read ? (
        <TeamAgentSkills
          header={header}
          teamId={teamId}
          teamName={team.name}
          permissions={permissions}
          hasSkills={hasSkills}
          onCreate={onCreate}
        />
      ) : (
        <SectionPageView
          {...header}
          toolbar={
            onCreate && (
              <PageToolbar
                create={<PageCreateButton label={t('skills.newSkill')} onClick={onCreate} />}
              />
            )
          }
        >
          {permissions ? (
            <p className="text-sm text-muted-foreground">{t('skills.noAccess')}</p>
          ) : (
            <ListSkeleton rows={3} rowClassName="h-12" />
          )}
        </SectionPageView>
      )}

      {creating && team && (
        <SkillCreateDialog
          teamId={teamId}
          teamName={team.name}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
