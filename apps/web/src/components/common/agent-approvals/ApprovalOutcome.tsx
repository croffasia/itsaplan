'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import Avatar from '@/components/common/Avatar';
import RelativeTime from '@/components/common/RelativeTime';
import { approvalSubject, failureText } from '@/utils/agentApproval';

const b = (chunks: ReactNode) => <b className="font-medium text-foreground">{chunks}</b>;

export default function ApprovalOutcome({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals.thread');
  const { status, decidedBy, decidedAt, comment, failed, result } = approval;
  const subject = approvalSubject(approval);
  const isAnswered = decidedBy !== null && (status === 'approved' || status === 'rejected');

  if (!subject && !isAnswered && !comment) return null;
  return (
    <div className="flex flex-col gap-2 ps-7 text-[13px] text-muted-foreground">
      {subject && (
        <p dir="auto" className="line-clamp-2 text-sm font-medium text-foreground">
          {subject}
        </p>
      )}
      {isAnswered && (
        <p className="flex items-center gap-2">
          <Avatar name={decidedBy.name} image={decidedBy.image} className="size-5 text-[9px]" />
          <span>
            {t.rich(status, { name: decidedBy.name, b })}
            {decidedAt && (
              <>
                {' · '}
                <RelativeTime value={decidedAt} />
              </>
            )}
          </span>
        </p>
      )}
      {comment && (
        <p dir="auto" className="whitespace-pre-wrap text-foreground">
          {comment}
        </p>
      )}
      {failed && result && (
        <p dir="auto" className="line-clamp-4 break-words whitespace-pre-wrap">
          {failureText(result)}
        </p>
      )}
    </div>
  );
}
