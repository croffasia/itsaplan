'use client';

import { Check, CircleSlash, TriangleAlert, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import { cn } from '@/lib/utils';
import { formatDurationShort } from '@/utils/dates';

const ICONS = { approved: Check, rejected: X, canceled: CircleSlash, failed: TriangleAlert };

export default function ApprovalStatus({
  approval,
  className,
}: {
  approval: AgentApproval;
  className?: string;
}) {
  const t = useTranslations('approvals.status');
  const state = approval.failed ? 'failed' : approval.status;
  const Icon = state === 'pending' ? null : ICONS[state];
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-full bg-muted ps-2 pe-2.5 text-xs font-medium',
        (state === 'failed' || state === 'rejected') && 'text-destructive',
        className,
      )}
    >
      {Icon ? (
        <Icon className="size-3.5 shrink-0" />
      ) : (
        <span className="size-1.5 rounded-full bg-amber-500" />
      )}
      {state === 'pending'
        ? t('pending', { age: formatDurationShort(approval.createdAt) })
        : t(state)}
    </span>
  );
}
