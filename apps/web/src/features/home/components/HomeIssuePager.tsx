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
  const loading = queries.some((query) => query.isFetching);
  const failed = queries.filter((query) => query.isError);
  if (failed.length || mentions?.isError) {
    return (
      <LoadFailed
        onRetry={() => {
          for (const query of failed) {
            if (query.isFetchNextPageError) void query.loadMore();
            else void query.refetch();
          }
          if (mentions?.isFetchNextPageError) void mentions.fetchNextPage();
          else if (mentions?.isError) void mentions.refetch();
        }}
      />
    );
  }
  if (!queries.some((query) => query.hasNextPage)) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-4 self-center"
      disabled={loading}
      onClick={() => queries.forEach((query) => void query.loadMore())}
    >
      {loading ? common('loading') : t('loadMoreIssues')}
    </Button>
  );
}
