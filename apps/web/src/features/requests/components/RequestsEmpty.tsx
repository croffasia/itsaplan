import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import ApprovalQueueEmptyArt from '@/components/common/agent-approvals/ApprovalQueueEmptyArt';
import { EmptyState } from '@/components/common/page/EmptyState';

// Shown while the workspace never had a request. `children` holds the action.
export default function RequestsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('approvals.queue.blank');
  return (
    <div className="flex h-full min-h-0">
      <EmptyState
        art={<ApprovalQueueEmptyArt />}
        title={t('title')}
        description={t('text')}
        docs="requests#requests-of-ai-agents"
      >
        {children}
      </EmptyState>
    </div>
  );
}
