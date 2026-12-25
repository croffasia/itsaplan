'use client';

import Link from 'next/link';
import type {
  AgentApproval,
  ApprovalSubjectCard as SubjectCard,
} from '@/lib/api/endpoints/agentApprovals';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import IssueLink from '@/components/common/IssueLink';
import { AssigneeAvatar, PriorityBadge } from '@/components/common/IssueBadges';
import { commentPreview } from '@/utils/commentPreview';
import { approvalSubjectPath, isPersonal } from '@/utils/agentApproval';
import { cn } from '@/lib/utils';
import ApprovalSubjectMark from './ApprovalSubjectMark';
import ApprovalSubjectMeta from './ApprovalSubjectMeta';
import ApprovalSubjectNotes from './ApprovalSubjectNotes';

// One object of a request. `dense` keeps it to one line, for a list of several.
export default function ApprovalSubjectCard({
  approval,
  card,
  dense,
}: {
  approval: AgentApproval;
  card: SubjectCard;
  dense: boolean;
}) {
  const ws = useWorkspaceSlug();
  const { kind, effect } = approval.subject!;
  const href = approvalSubjectPath(ws, approval, card);
  const text = !dense && card.text ? commentPreview(card.text) : '';
  const className = cn(
    'flex flex-col gap-3',
    href && '-mx-2 -my-1.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/50',
  );

  const content = (
    <>
      {!dense && card.notes && card.notes.length > 0 && <ApprovalSubjectNotes notes={card.notes} />}
      <span className="flex items-start gap-3">
        <ApprovalSubjectMark kind={kind} card={card} />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span dir="auto" className={cn('font-medium break-words', dense && 'truncate')}>
            {card.key && (
              <span className="me-2 font-normal text-subtle-foreground tabular-nums">
                {card.key}
              </span>
            )}
            {card.name}
          </span>
          {!dense && <ApprovalSubjectMeta card={card} effect={effect} />}
          {text && (
            <span
              dir="auto"
              className={cn(
                'line-clamp-3 text-[13px] leading-5',
                kind === 'comment' ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {text}
            </span>
          )}
        </span>
        <span className="flex h-5 shrink-0 items-center gap-2">
          {card.priority && <PriorityBadge priority={card.priority} />}
          {card.person && !isPersonal(kind) && (
            <AssigneeAvatar name={card.person.name} image={card.person.image} />
          )}
        </span>
      </span>
    </>
  );

  if (!href) return <div className={className}>{content}</div>;
  if (kind === 'issue') {
    return (
      <IssueLink issueId={Number(card.id)} href={href} className={className}>
        {content}
      </IssueLink>
    );
  }
  return (
    <Link href={href} className={className}>
      {content}
    </Link>
  );
}
