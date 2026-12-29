import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import TeamAgentToolsEmptyArt from './TeamAgentToolsEmptyArt';

// What a tool is, for a team with none. `children` holds the buttons that add one; without them
// the reader is told whom to ask.
export default function TeamAgentToolsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('teams.tools');
  const tAsk = useTranslations('teams.agents');
  return (
    <EmptyState
      art={<TeamAgentToolsEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="tools"
    >
      {children || <p className="text-muted-foreground">{tAsk('toolsEmptyAsk')}</p>}
    </EmptyState>
  );
}
