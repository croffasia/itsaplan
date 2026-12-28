'use client';

import { Archive, ShieldCheck, Trash2 } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import type { AgentApproval, ApprovalSubjectContent } from '@/lib/api/endpoints/agentApprovals';
import { useSubjectCounts } from '@/hooks/useSubjectCounts';
import { cn } from '@/lib/utils';
import ApprovalSubtasks from './ApprovalSubtasks';

// What an archived object takes along. Its comments and files stay on it, so they are not told.
const ARCHIVED = ['subtasks', 'pages'];

// What goes with the objects of a request, and what stays without them.
export default function ApprovalSubjectFate({ approval }: { approval: AgentApproval }) {
  const t = useTranslations('approvals.card');
  const format = useFormatter();
  const counted = useSubjectCounts();
  const { effect, cards, total, ...subject } = approval.subject!;
  const contents = subject.contents ?? cards.flatMap((card) => card.contents ?? []);
  const isDelete = effect === 'delete';
  if (!isDelete && effect !== 'archive') return null;

  const all = new Map<string, ApprovalSubjectContent>();
  for (const one of contents) {
    if (!isDelete && !ARCHIVED.includes(one.of)) continue;
    const key = `${one.of} ${one.stays ?? false}`;
    all.set(key, { ...one, count: one.count + (all.get(key)?.count ?? 0) });
  }
  const list = (stays: boolean) =>
    format.list([...all.values()].filter((one) => !!one.stays === stays).map(counted));
  const gone = list(false);
  const kept = list(true);
  const Icon = isDelete ? Trash2 : Archive;
  const subtasks = total === 1 ? contents.find(({ of }) => of === 'subtasks') : undefined;
  const subtaskList = subtasks && <ApprovalSubtasks approval={approval} total={subtasks.count} />;

  if (!gone && !kept) return null;
  return (
    <div className="flex flex-col gap-4">
      {gone && (
        <p className="flex items-start gap-3">
          <Icon
            className={cn(
              'mt-0.5 size-4 shrink-0',
              isDelete ? 'text-destructive' : 'text-muted-foreground',
            )}
          />
          <span>{t(isDelete ? 'deleted' : 'archived', { list: gone })}</span>
        </p>
      )}
      {!subtasks?.stays && subtaskList}
      {kept && (
        <p className="flex items-start gap-3 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>{t('kept', { list: kept })}</span>
        </p>
      )}
      {subtasks?.stays && subtaskList}
    </div>
  );
}
