import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import ShowMoreButton from '@/components/common/ShowMoreButton';
import {
  type InternalCommentScope,
  useInternalComments,
} from '../../services/internalComments.service';
import type { InternalDrafts } from '../../hooks/useInternalDrafts';
import InternalCommentEditor from './InternalCommentEditor';
import InternalCommentItem from './InternalCommentItem';

export default function InternalCommentList({
  scope,
  canWrite,
  drafts,
}: {
  scope: InternalCommentScope;
  canWrite: boolean;
  drafts: InternalDrafts;
}) {
  const t = useTranslations('issue');
  const common = useTranslations('common');
  const query = useInternalComments(scope);

  if (query.isError) {
    return (
      <div role="alert" className="text-sm">
        {common('loadFailed.title')}
        <Button variant="ghost" size="sm" onClick={() => void query.refetch()}>
          {common('loadFailed.retry')}
        </Button>
      </div>
    );
  }
  if (!query.data || !query.isFetchedAfterMount) {
    return <p className="text-sm text-muted-foreground">{common('loading')}</p>;
  }

  const comments = query.data.pages.flatMap((page) => page.items);
  return (
    <>
      {canWrite && <InternalCommentEditor scope={scope} draft={drafts()} />}
      {comments.length === 0 && <p className="text-sm text-muted-foreground">{t('noComments')}</p>}
      {comments.map((comment) => (
        <InternalCommentItem
          key={comment.id}
          scope={scope}
          comment={comment}
          draft={drafts(comment.id)}
          canEdit={canWrite && comment.authorId === scope.userId}
        />
      ))}
      {query.hasNextPage && (
        <ShowMoreButton
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        />
      )}
    </>
  );
}
