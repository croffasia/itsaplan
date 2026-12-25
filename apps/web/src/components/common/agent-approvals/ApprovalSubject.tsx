'use client';

import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { cn } from '@/lib/utils';
import { approvalContent } from '@/utils/agentApproval';
import AgentChatToolDisclosure from '../agent-chat/AgentChatToolDisclosure';
import ApprovalArguments from './ApprovalArguments';
import ApprovalNoteChanges from './ApprovalNoteChanges';
import ApprovalSubjectCard from './ApprovalSubjectCard';
import ApprovalSubjectFate from './ApprovalSubjectFate';

// What an action changes: the objects as they were when the agent asked, or its arguments alone
// when it has no object.
export default function ApprovalSubject({
  approval,
  inset = false,
}: {
  approval: AgentApproval;
  // Part of a card. Else it is a card of its own.
  inset?: boolean;
}) {
  const t = useTranslations('approvals.card');
  const { subject } = approval;
  const { facts, texts } = approvalContent(approval);
  const more = subject ? subject.total - subject.cards.length : 0;
  const noteChanges = subject?.cards[0]?.noteChanges ?? [];

  if (!subject && facts.length === 0 && texts.length === 0) return null;
  return (
    <div
      className={cn('flex flex-col gap-6 text-sm', !inset && 'rounded-xl bg-card p-6 shadow-sm')}
    >
      {subject && (
        <div className="flex flex-col gap-2">
          {subject.cards.map((card) => (
            <ApprovalSubjectCard
              key={card.id ?? 'new'}
              approval={approval}
              card={card}
              dense={subject.total > 1}
            />
          ))}
          {more > 0 && (
            <div className="ps-7">
              <AgentChatToolDisclosure label={t('more', { count: more })} code={false}>
                <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                  {subject.others?.map((name) => (
                    <li key={name} dir="auto" className="break-words">
                      {name}
                    </li>
                  ))}
                </ul>
              </AgentChatToolDisclosure>
            </div>
          )}
        </div>
      )}
      {(noteChanges.length > 0 || facts.length > 0 || texts.length > 0) && (
        <div
          className={cn(
            'flex flex-col gap-3',
            subject && 'ps-7',
            inset && 'max-h-72 overflow-y-auto',
          )}
        >
          {noteChanges.length > 0 && <ApprovalNoteChanges changes={noteChanges} />}
          <ApprovalArguments approval={approval} />
        </div>
      )}
      {subject && <ApprovalSubjectFate approval={approval} />}
    </div>
  );
}
