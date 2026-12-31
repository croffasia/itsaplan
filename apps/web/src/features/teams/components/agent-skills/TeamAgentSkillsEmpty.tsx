import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import TeamAgentSkillsEmptyArt from './TeamAgentSkillsEmptyArt';

// What a skill is, for a library with none. `children` holds the button that creates one; without
// it the reader is told who adds them. `shared` is the workspace's library as a team sees it.
export default function TeamAgentSkillsEmpty({
  shared,
  children,
}: {
  shared: boolean;
  children: ReactNode;
}) {
  const t = useTranslations('teams.skills');
  const tAsk = useTranslations('teams.agents');
  const tSection = useTranslations('teams.sections.agentSkills');
  if (shared) {
    return (
      <EmptyState
        art={<TeamAgentSkillsEmptyArt />}
        title={t('sharedEmpty')}
        description={children ? tSection('workspaceDescription') : t('sharedManagers')}
        docs="skills"
      >
        {children}
      </EmptyState>
    );
  }
  return (
    <EmptyState
      art={<TeamAgentSkillsEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="skills"
    >
      {children || <p className="text-muted-foreground">{tAsk('skillsEmptyAsk')}</p>}
    </EmptyState>
  );
}
