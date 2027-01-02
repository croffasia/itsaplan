import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import LoadFailed from '@/components/common/page/LoadFailed';
import type { useNotificationsQuery } from '@/services/notifications.service';
import type { useMyOpenIssuesQuery } from '../services/home.service';

// Group expansion only shows rows already loaded. This footer fetches the next page.
export default function HomeIssuePager({
  queries,
  mentions,
}: {
  queries: ReturnType<typeof useMyOpenIssuesQuery>[];
  mentions?: ReturnType<typeof useNotificationsQuery>;
}) {
  const t = useTranslations('home');
  const common = useTranslations('common');
  const more = queries.filter((query) => query.hasNextPage && !query.isError);
  const loading = more.some((query) => query.isFetching);
  const failed = queries.filter((query) => query.isError);

  function retry() {
    for (const query of failed) {
      if (query.isFetchNextPageError) void query.loadMore();
      else void query.refetch();
    }
    if (mentions?.isFetchNextPageError) void mentions.fetchNextPage();
    else if (mentions?.isError) void mentions.refetch();
  }

  return (
    <>
      {more.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="mt-4 self-center"
          disabled={loading}
          onClick={() => more.forEach((query) => void query.loadMore())}
        >
          {loading ? common('loading') : t('loadMoreIssues')}
        </Button>
      )}
      {(failed.length > 0 || mentions?.isError) && <LoadFailed onRetry={retry} />}
    </>
  );
}
