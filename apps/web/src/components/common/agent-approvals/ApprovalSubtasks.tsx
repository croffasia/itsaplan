'use client';

import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import ApprovalSubjectCard from './ApprovalSubjectCard';

// The subtasks right under the work item of a request, and how many more there are, those under
// them included.
export default function ApprovalSubtasks({
  approval,
  total,
}: {
  approval: AgentApproval;
  total: number;
}) {
  const t = useTranslations('approvals.card');
  const subtasks = approval.subject!.cards[0].subtasks ?? [];
  const more = total - subtasks.length;

  if (subtasks.length === 0) return null;
  return (
    <div className="flex flex-col gap-3.5 ps-7">
      {subtasks.map((card) => (
        <ApprovalSubjectCard key={card.id} approval={approval} card={card} dense />
      ))}
      {more > 0 && <p className="ps-7 text-muted-foreground">{t('more', { count: more })}</p>}
    </div>
  );
}
