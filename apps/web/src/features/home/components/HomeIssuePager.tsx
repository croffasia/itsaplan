import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import LoadFailed from '@/components/common/page/LoadFailed';
import type { useMyOpenIssuesQuery } from '../services/home.service';

// Group expansion only shows rows already loaded. This footer fetches the next page.
export default function HomeIssuePager({
  queries,
}: {
  queries: ReturnType<typeof useMyOpenIssuesQuery>[];
}) {
  const t = useTranslations('home');
  const common = useTranslations('common');
  const loading = queries.some((query) => query.isFetching);
  const failed = queries.filter((query) => query.isFetchNextPageError);
  if (!loading && failed.length) {
    return <LoadFailed onRetry={() => failed.forEach((query) => void query.loadMore())} />;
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
