import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import AgentsEmptyArt from './AgentsEmptyArt';

// What an agent is, in place of a list that has none. `children` holds the action, or says who
// adds agents.
export default function AgentsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('teams.agents');
  return (
    <EmptyState
      art={<AgentsEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="ai-agents"
    >
      {children}
    </EmptyState>
  );
}
