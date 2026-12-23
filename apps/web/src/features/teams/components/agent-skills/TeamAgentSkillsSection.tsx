'use client';

import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useTeam, useTeamQuery } from '@/services/teams.service';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { SkillCreateDialog } from './SkillCreateDialog';
import TeamAgentSkills from './TeamAgentSkills';

// The skill library of a team: the SKILL.md documents its projects' internal agents
// load on demand, shared by every one of them.
export default function TeamAgentSkillsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.agent_skills;
  const summary = useTeam(teamId);
  const [creating, setCreating] = useState(false);
  const add = permissions?.create && (
    <Button size="sm" className="h-8 gap-1.5" onClick={() => setCreating(true)}>
      <Plus className="size-3.5" />
      {t('skills.newSkill')}
    </Button>
  );

  let content: ReactNode;
  if (!permissions || !team) {
    content = <ListSkeleton rows={3} rowClassName="h-12" />;
  } else if (!permissions.read) {
    content = <p className="text-sm text-muted-foreground">{t('skills.noAccess')}</p>;
  } else {
    content = (
      <TeamAgentSkills teamId={teamId} teamName={team.name} permissions={permissions} add={add} />
    );
  }

  return (
    <SectionPageView
      title={t('sections.agentSkills.title')}
      description={t('sections.agentSkills.description')}
      wide
      actions={(!permissions?.read || !!summary?.skillCount) && add}
    >
      {content}

      {creating && team && (
        <SkillCreateDialog
          teamId={teamId}
          teamName={team.name}
          onClose={() => setCreating(false)}
        />
      )}
    </SectionPageView>
  );
}
