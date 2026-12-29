'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { SkillScope } from '@/lib/api/endpoints/agentSkills';
import { useSkillOptionsQuery } from '@/services/agentSkills.service';
import { useTeam, useTeamQuery } from '@/services/teams.service';
import { workspacePath } from '@/utils/paths';
import PageCreateButton from '@/components/common/page/PageCreateButton';
import PageToolbar from '@/components/common/page/PageToolbar';
import SectionPageView from '@/components/common/page/SectionPageView';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Button } from '@/components/ui/button';
import { useManagesWorkspace } from '../../hooks/useManagesWorkspace';
import { SkillCreateDialog } from './SkillCreateDialog';
import AgentSkillLibrary from './AgentSkillLibrary';
import SkillScopeTabs from './SkillScopeTabs';

const READ_ONLY = { edit: false, delete: false };

// The skills the team's internal agents can use: its own, and those its workspace shares. The
// shared ones are only read here, since a change to one reaches the agents of every team.
export default function TeamAgentSkillsSection({ teamId }: { teamId: number }) {
  const t = useTranslations('teams');
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.agent_skills;
  const hasSkills = !!useTeam(teamId)?.skillCount;
  const managesWorkspace = useManagesWorkspace(team?.workspaceId);
  const options = useSkillOptionsQuery(permissions?.read ? teamId : null).data;
  const sharedCount = options?.filter((skill) => skill.workspaceId != null).length;
  const [scope, setScope] = useState<SkillScope>('team');
  const [creating, setCreating] = useState(false);
  const shared = scope === 'workspace';
  const canCreate = shared ? managesWorkspace : permissions?.create;
  const onCreate = canCreate ? () => setCreating(true) : undefined;
  const header = {
    title: t('sections.agentSkills.title'),
    description: t('sections.agentSkills.description'),
    docs: 'skills',
    wide: true,
  };

  return (
    <>
      {team && permissions?.read ? (
        <AgentSkillLibrary
          header={header}
          library={{ teamId }}
          scope={scope}
          tabs={(resetPage) => (
            <SkillScopeTabs
              value={scope}
              counts={{ team: options && options.length - sharedCount!, workspace: sharedCount }}
              onChange={(next) => {
                setScope(next);
                resetPage();
              }}
            >
              {shared && !!sharedCount && managesWorkspace && (
                <Button asChild variant="ghost" size="sm" className="h-8">
                  <Link href={workspacePath(team.workspaceSlug, 'agent-skills')}>
                    {t('skills.sharedManage')}
                  </Link>
                </Button>
              )}
              {shared && !!sharedCount && !managesWorkspace && (
                <p className="text-xs text-muted-foreground">{t('skills.sharedManagers')}</p>
              )}
            </SkillScopeTabs>
          )}
          permissions={shared ? READ_ONLY : permissions}
          hasSkills={shared ? undefined : hasSkills}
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
          library={shared ? { workspaceId: team.workspaceId } : { teamId }}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
