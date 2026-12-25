import { useTranslations } from 'next-intl';
import type { ApprovalSubjectContent } from '@/lib/api/endpoints/agentApprovals';
import { byKey } from '@/utils/messageKey';

// "3 subtasks", "2 files": what belongs to the object of a request.
export function useSubjectCounts() {
  const t = byKey(useTranslations('approvals.card.of'));
  return ({ of, count }: ApprovalSubjectContent) => t(of, { count });
}
