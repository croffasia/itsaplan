'use client';

import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import Avatar from '@/components/common/Avatar';

// Whom a request waits for, for someone who does not decide on it.
export default function ApprovalWaits({ approval: { assignee } }: { approval: AgentApproval }) {
  const t = useTranslations('approvals');
  return (
    <p className="flex items-center gap-2 ps-7 text-[13px] text-muted-foreground">
      {assignee && (
        <Avatar name={assignee.name} image={assignee.image} className="size-5 text-[9px]" />
      )}
      {assignee ? t('waitsFor', { name: assignee.name }) : t('waitsForTeam')}
    </p>
  );
}
