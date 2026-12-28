'use client';

import { Bot, Check, CircleSlash, TriangleAlert, X } from 'lucide-react';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import Avatar from '@/components/common/Avatar';
import HomeScopePath from '@/components/common/home-scope/HomeScopePath';
import { cn } from '@/lib/utils';
import { approvalSubject } from '@/utils/agentApproval';
import { formatDurationShort } from '@/utils/dates';

const ICONS = { pending: Bot, approved: Check, rejected: X, canceled: CircleSlash };

// One request in a list. `path` is the path of its project, in a list across projects. `page` is
// the object whose page holds the list, which the row does not name again.
export default function ApprovalRow({
  approval,
  path,
  page,
  selected,
  onSelect,
}: {
  approval: AgentApproval;
  path?: string[];
  page?: { kind: string; id: number };
  selected: boolean;
  onSelect: () => void;
}) {
  const { status, failed, agent } = approval;
  const Icon = failed ? TriangleAlert : ICONS[status];
  const person = approval.decidedBy ?? approval.assignee;
  const place = path?.slice(0, -1) ?? [];
  const { cards, kind, total } = approval.subject ?? {};
  const isOwn = page && total === 1 && kind === page.kind && cards?.[0].id === page.id;
  const subject = !isOwn && approvalSubject(approval);
  const meta = [path?.at(-1), agent.name, subject].filter(Boolean).join(' · ');
  const age = (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {formatDurationShort(approval.decidedAt ?? approval.createdAt)}
    </span>
  );

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected || undefined}
      className={cn(
        'flex w-full flex-col gap-1.5 border-b px-4 py-3 text-start transition-colors',
        selected ? 'bg-accent' : 'hover:bg-accent/50',
      )}
    >
      {place.length > 0 && (
        <span className="flex w-full items-center gap-3 ps-7">
          <HomeScopePath names={place} />
          {age}
        </span>
      )}
      <span className="flex w-full items-start gap-3">
        <Icon
          className={cn(
            'mt-0.5 size-4 shrink-0 text-muted-foreground',
            failed && 'text-destructive',
          )}
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm">{approval.title}</span>
          <span dir="auto" className="mt-0.5 block truncate text-xs text-muted-foreground">
            {meta}
          </span>
        </span>
        <span className="flex h-5 shrink-0 items-center gap-1">
          {person && (
            <Avatar
              name={person.name}
              image={person.image}
              title={person.name}
              className="size-4 text-[8px]"
            />
          )}
          {place.length === 0 && <span className="flex ps-1.5">{age}</span>}
        </span>
      </span>
    </button>
  );
}
