import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import RunnerQueueEmptyArt from './RunnerQueueEmptyArt';

// What a run is and what starts one, for a scope with no run.
export default function RunnerQueueEmpty({ children }: { children?: ReactNode }) {
  const t = useTranslations('issue.agentRuns');
  return (
    <EmptyState
      art={<RunnerQueueEmptyArt />}
      title={t('queueEmpty')}
      description={t('queueEmptyHint')}
      docs="agents-on-issues#follow-the-work"
    >
      {children}
    </EmptyState>
  );
}
