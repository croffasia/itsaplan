'use client';

import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/core/client';
import { useApprovalQuery } from '@/services/agentApprovals.service';
import { Skeleton } from '@/components/ui/skeleton';
import ApprovalView from './ApprovalView';

export default function ApprovalDetail({ id }: { id: number }) {
  const t = useTranslations('approvals');
  const query = useApprovalQuery(id);

  // Also a request given to someone else while it is open here.
  if (query.error instanceof ApiError && query.error.status === 404) {
    return <p className="px-6 py-10 text-center text-sm text-muted-foreground">{t('gone')}</p>;
  }
  if (query.isLoadingError) {
    return (
      <button
        type="button"
        className="w-full px-6 py-10 text-sm text-muted-foreground hover:text-foreground"
        onClick={() => void query.refetch()}
      >
        {t('loadFailed')}
      </button>
    );
  }
  return (
    <div className="@container flex min-h-0 flex-1">
      {query.data ? (
        <ApprovalView key={id} approval={query.data} />
      ) : (
        <div className="mx-auto w-full max-w-3xl space-y-3 px-8 py-7">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-6 w-32" />
          <Skeleton className="mt-6 h-32 w-full" />
        </div>
      )}
    </div>
  );
}
