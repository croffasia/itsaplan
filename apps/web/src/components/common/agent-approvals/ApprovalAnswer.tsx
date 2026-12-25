'use client';

import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { useDecideApproval } from '@/services/agentApprovals.service';
import RequestDockFoot from '@/components/common/requests/RequestDockFoot';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

// `compact` puts the answer on one line, for a card in a conversation.
export default function ApprovalAnswer({
  approval,
  compact = false,
  onDecided,
}: {
  approval: AgentApproval;
  compact?: boolean;
  onDecided?: (approval: AgentApproval) => void;
}) {
  const t = useTranslations('approvals');
  const [comment, setComment] = useState('');
  const decide = useDecideApproval(approval.id);

  // The card may give way to the outcome before the answer comes, which drops a mutate callback.
  const answer = (approve: boolean) =>
    void decide
      .mutateAsync({ approve, comment: comment.trim() || undefined })
      .then(onDecided, () => undefined);

  const field = (
    <Textarea
      dir="auto"
      rows={compact ? 1 : 3}
      maxLength={5000}
      aria-label={t('comment')}
      placeholder={t('commentPlaceholder')}
      value={comment}
      disabled={decide.isPending}
      onChange={(event) => setComment(event.target.value)}
      className={cn(
        'resize-none rounded-none border-0 bg-transparent p-0 shadow-none focus-visible:ring-0 dark:bg-transparent',
        compact ? 'my-1 min-h-6 min-w-40 flex-1' : 'min-h-16',
      )}
    />
  );
  const buttons = (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="text-destructive hover:text-destructive"
        disabled={decide.isPending}
        onClick={() => answer(false)}
      >
        <X />
        {t('reject')}
      </Button>
      <Button size="sm" disabled={decide.isPending} onClick={() => answer(true)}>
        <Check />
        {t('approve')}
      </Button>
    </>
  );

  if (compact) {
    return (
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1 rounded-lg bg-muted/50 py-1.5 ps-3 pe-1.5">
        {field}
        <div className="ms-auto flex items-center gap-1">{buttons}</div>
      </div>
    );
  }
  return (
    <div className="rounded-xl bg-card shadow-lg">
      <div className="px-4 pt-3">{field}</div>
      <RequestDockFoot hint={t('commentHint')}>{buttons}</RequestDockFoot>
    </div>
  );
}
