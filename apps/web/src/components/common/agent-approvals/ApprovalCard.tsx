'use client';

import Link from 'next/link';
import { ShieldQuestionMark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { cn } from '@/lib/utils';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { approvalPath } from '@/utils/paths';
import ApprovalAnswer from './ApprovalAnswer';
import ApprovalOutcome from './ApprovalOutcome';
import ApprovalStatus from './ApprovalStatus';
import ApprovalSubject from './ApprovalSubject';
import ApprovalWaits from './ApprovalWaits';

// A request where it was made, answered in place: in a chat, under a comment or on a canvas.
export default function ApprovalCard({
  approval,
  onDecided,
}: {
  approval: AgentApproval;
  onDecided?: (approval: AgentApproval) => void;
}) {
  const t = useTranslations('approvals');
  const ws = useWorkspaceSlug();
  const { id, title, subject, project, status, canDecide, canOpen } = approval;
  // An object that exists links to its page, and a new one says nowhere else where it goes.
  const place = !subject || subject.effect === 'create' ? project?.name : undefined;

  return (
    <div className="flex w-full flex-col gap-5 rounded-xl bg-card p-5 text-sm shadow-sm">
      <div className="flex items-start gap-3">
        <ShieldQuestionMark className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
        <p className={cn('min-w-0 flex-1', subject ? 'text-muted-foreground' : 'font-medium')}>
          {canOpen ? (
            <Link
              href={approvalPath(ws, id)}
              title={t('queue.number', { id })}
              className="transition-colors hover:text-foreground"
            >
              {title}
            </Link>
          ) : (
            title
          )}
          {place && <span className="font-normal text-muted-foreground"> · {place}</span>}
        </p>
        <ApprovalStatus approval={approval} className="h-5 shrink-0 bg-transparent p-0" />
      </div>
      {status === 'pending' ? (
        <>
          <ApprovalSubject approval={approval} inset />
          {canDecide ? (
            <ApprovalAnswer approval={approval} compact onDecided={onDecided} />
          ) : (
            <ApprovalWaits approval={approval} />
          )}
        </>
      ) : (
        <ApprovalOutcome approval={approval} />
      )}
    </div>
  );
}
