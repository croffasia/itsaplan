'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { ApprovalListParams } from '@/lib/api/endpoints/agentApprovals';
import type { InboxScope } from '@/lib/api/endpoints/notifications';
import { useApprovalCountsQuery, useApprovalsQuery } from '@/services/agentApprovals.service';
import { cn } from '@/lib/utils';
import { APPROVAL_TABS, type ApprovalTab } from '@/utils/agentApproval';
import { isTypingTarget } from '@/utils/hotkeys';
import ApprovalQueueDetail from './ApprovalQueueDetail';
import ApprovalQueueList from './ApprovalQueueList';
import ApprovalQueueTabs from './ApprovalQueueTabs';

const TAB_FILTER: Record<ApprovalTab, Pick<ApprovalListParams, 'state' | 'mine'>> = {
  mine: { state: 'open', mine: true },
  open: { state: 'open' },
  decided: { state: 'decided' },
};

// The requests of agents in `scope`, a list beside the one opened.
export default function ApprovalQueue({
  scope,
  paths,
  header,
  channel,
}: {
  scope: InboxScope;
  paths: Map<number, string[]>;
  header: ReactNode;
  channel?: ApprovalListParams['channel'];
}) {
  const t = useTranslations('approvals.queue');
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tab = APPROVAL_TABS.find((one) => one === params.get('tab')) ?? 'mine';
  const selectedId = Number(params.get('approval')) || null;
  const list = useApprovalsQuery({ scope, channel, ...TAB_FILTER[tab] });
  const counts = useApprovalCountsQuery(scope, channel).data;
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  const go = (next: { tab?: ApprovalTab; approval: number | null }) => {
    const query = new URLSearchParams(params);
    if (next.tab === 'mine') query.delete('tab');
    else if (next.tab) query.set('tab', next.tab);
    if (next.approval === null) query.delete('approval');
    else query.set('approval', String(next.approval));
    const search = query.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  };

  const step = (by: 1 | -1) => {
    const at = items.findIndex((one) => one.id === selectedId);
    const next = at < 0 ? items[0] : items[at + by];
    if (next) go({ approval: next.id });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTypingTarget(event.target)) return;
      // An open menu closes with Escape and finds its items by letter.
      if (event.defaultPrevented || (event.target as Element).closest('[role="menu"]')) return;
      if (event.key === 'Escape' && selectedId !== null) go({ approval: null });
      else if (event.key === 'j') step(1);
      else if (event.key === 'k') step(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="flex h-full min-h-0">
      <div
        className={cn(
          'flex w-full min-w-0 flex-col md:max-w-sm md:border-e',
          selectedId !== null && 'hidden md:flex',
        )}
      >
        <div className="px-4 pt-3">
          {header}
          <ApprovalQueueTabs
            tab={tab}
            counts={counts}
            onTab={(next) => go({ tab: next, approval: null })}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto border-t">
          <ApprovalQueueList
            tab={tab}
            list={list}
            items={items}
            paths={paths}
            selectedId={selectedId}
            onSelect={(id) => go({ approval: id })}
          />
        </div>
      </div>
      {selectedId !== null ? (
        <ApprovalQueueDetail id={selectedId} onBack={() => go({ approval: null })} onStep={step} />
      ) : (
        items.length > 0 && (
          <div className="hidden flex-1 items-center justify-center text-sm text-muted-foreground md:flex">
            {t('select')}
          </div>
        )
      )}
    </div>
  );
}
