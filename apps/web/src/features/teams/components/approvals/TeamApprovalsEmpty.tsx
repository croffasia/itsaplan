import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import ApprovalQueueEmptyArt from '@/components/common/agent-approvals/ApprovalQueueEmptyArt';
import { EmptyState } from '@/components/common/page/EmptyState';

// Shown to a team whose agents ask about nothing. `children` holds the action.
export default function TeamApprovalsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('approvals.actions');
  return (
    <EmptyState
      art={<ApprovalQueueEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="agent-actions"
    >
      {children}
    </EmptyState>
  );
}
