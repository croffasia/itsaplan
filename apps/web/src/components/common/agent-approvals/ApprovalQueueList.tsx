'use client';

import { useTranslations } from 'next-intl';
import type { AgentApproval } from '@/lib/api/endpoints/agentApprovals';
import type { useApprovalsQuery } from '@/services/agentApprovals.service';
import { Button } from '@/components/ui/button';
import type { ApprovalTab } from '@/utils/agentApproval';
import ApprovalRow from './ApprovalRow';

export default function ApprovalQueueList({
  tab,
  list,
  items,
  paths,
  selectedId,
  onSelect,
}: {
  tab: ApprovalTab;
  list: ReturnType<typeof useApprovalsQuery>;
  items: AgentApproval[];
  paths: Map<number, string[]>;
  selectedId: number | null;
  onSelect: (id: number) => void;
}) {
  const t = useTranslations('approvals.queue');
  const tCommon = useTranslations('common');

  if (list.isLoadingError) {
    return (
      <button
        type="button"
        className="w-full px-4 py-6 text-sm text-muted-foreground hover:text-foreground"
        onClick={() => void list.refetch()}
      >
        {t('loadFailed')}
      </button>
    );
  }
  if (items.length === 0 && !list.isLoading) {
    return (
      <p className="flex h-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
        {t(`empty.${tab}`)}
      </p>
    );
  }
  return (
    <>
      {items.map((approval) => (
        <ApprovalRow
          key={approval.id}
          approval={approval}
          path={approval.project ? paths.get(approval.project.id) : undefined}
          selected={approval.id === selectedId}
          onSelect={() => onSelect(approval.id)}
        />
      ))}
      {list.hasNextPage && (
        <div className="p-3">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
          >
            {tCommon('showMore')}
          </Button>
        </div>
      )}
    </>
  );
}
