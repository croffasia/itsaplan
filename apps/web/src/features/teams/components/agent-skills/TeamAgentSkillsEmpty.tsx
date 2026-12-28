import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import TeamAgentSkillsEmptyArt from './TeamAgentSkillsEmptyArt';

// What a skill is, for a team with none. `children` holds the button that creates one; without it
// the reader is told whom to ask.
export default function TeamAgentSkillsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('teams.skills');
  const tAsk = useTranslations('teams.agents');
  return (
    <EmptyState art={<TeamAgentSkillsEmptyArt />} title={t('empty')} description={t('emptyHint')}>
      {children || <p className="text-muted-foreground">{tAsk('skillsEmptyAsk')}</p>}
    </EmptyState>
  );
}
