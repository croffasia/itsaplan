'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { useApprovalsQuery } from '@/services/agentApprovals.service';
import { Button } from '@/components/ui/button';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { openableApprovals } from '@/utils/agentApproval';
import { approvalPath } from '@/utils/paths';
import ApprovalRow from './ApprovalRow';

export default function PageApprovals({
  page,
  list,
}: {
  page: { kind: string; id: number };
  list: ReturnType<typeof useApprovalsQuery>;
}) {
  const tCommon = useTranslations('common');
  const ws = useWorkspaceSlug();
  const router = useRouter();
  return (
    <>
      <div className="overflow-hidden rounded-xl bg-card *:border-b-0">
        {openableApprovals(list.data).map((approval) => (
          <ApprovalRow
            key={approval.id}
            approval={approval}
            page={page}
            selected={false}
            onSelect={() => router.push(approvalPath(ws, approval.id))}
          />
        ))}
      </div>
      {list.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-1"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {tCommon('showMore')}
        </Button>
      )}
    </>
  );
}
