import { useTranslations } from 'next-intl';
import type { ProjectScaffold } from '@/lib/api/endpoints/projects';
import type { LinkedRepositoryIssue } from '@/lib/api/endpoints/git';
import { useSession } from '@/lib/auth-client';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { type ActivityFeedView, type ActivityTab } from '../../hooks/useActivityFeedView';
import { useCommentAnchor } from '../../hooks/useCommentAnchor';
import { CommentLinkProvider } from '../../context/commentLink';
import { commentAccess } from '../../utils/commentAccess';
import InternalComments from './InternalComments';
import CommentComposer, { type ComposerContext } from './CommentComposer';
import IssueActivityToolbar from './IssueActivityToolbar';
import IssueFeedList from './IssueFeedList';
import IssueGroupedFeed from './IssueGroupedFeed';
import IssueAgentRunsPanel from './IssueAgentRunsPanel';

const EMPTY_TEXT = {
  all: 'noActivity',
  comments: 'noComments',
  history: 'noHistory',
  worklog: 'noWorklog',
  agentRuns: 'agentRuns.empty',
} as const satisfies Record<ActivityTab, string>;

export default function IssueActivityFeed({
  issueId,
  project,
  sequenceNumber,
  imageByUserId,
  view,
  canReadAgentRuns,
  commentId,
  repositoryIssue,
}: {
  issueId: number;
  project: ProjectScaffold;
  sequenceNumber: number;
  imageByUserId: Map<string, string | null>;
  view: ActivityFeedView;
  canReadAgentRuns: boolean;
  commentId: number | null;
  repositoryIssue: LinkedRepositoryIssue | null;
}) {
  const tIssue = useTranslations('issue');
  const t = useTranslations('issue.comments');
  const { data: session } = useSession();
  const highlightedId = useCommentAnchor(issueId, view, commentId);

  const user = session?.user ?? null;
  const projectKey = project.project.ref;
  const access = commentAccess(project.permissions);
  const composer: ComposerContext = {
    canAttach: access.attach,
    canComment: access.comment && !!user,
    issueId,
    projectKey,
    userId: user?.id ?? null,
    authorName: user?.name || user?.email || t('you'),
    authorImage: (user as { image?: string | null } | null)?.image ?? null,
    repositoryIssue,
  };
  const emptyText = tIssue(EMPTY_TEXT[view.tab]);

  let content;
  if (view.tab === 'agentRuns') {
    content = <IssueAgentRunsPanel issueId={issueId} canRead={canReadAgentRuns} />;
  } else if (view.grouped) {
    content = (
      <IssueGroupedFeed
        issueId={issueId}
        slice={view.slice}
        columns={project.columns}
        imageByUserId={imageByUserId}
        composer={composer}
        emptyText={emptyText}
      />
    );
  } else {
    content = (
      <IssueFeedList
        issueId={issueId}
        slice={view.slice}
        imageByUserId={imageByUserId}
        composer={composer}
        emptyText={emptyText}
      />
    );
  }

  return (
    <div className="mt-8">
      {access.readInternal && user && (
        <InternalComments
          key={JSON.stringify([project.project.id, issueId, user.id])}
          scope={{ projectId: project.project.id, issueId, userId: user.id }}
          canWrite={access.writeInternal}
        />
      )}
      <h3 className="mb-4 text-xs font-medium tracking-wide text-subtle-foreground uppercase">
        {tIssue('activityHeading')}
      </h3>

      {access.readInternal && composer.canComment && (
        <p className="mb-2 text-xs text-muted-foreground">{tIssue('internalComments.shared')}</p>
      )}
      {/* Keyed, so a post that ends after the panel moved to another issue cannot clear
          that issue's box. */}
      {composer.canComment && <CommentComposer key={issueId} {...composer} />}

      {view.ready && (
        <Tabs
          value={view.tab}
          onValueChange={(value) => view.setTab(value as ActivityTab)}
          className="mt-5 gap-3"
        >
          <IssueActivityToolbar issueId={issueId} view={view} canReadAgentRuns={canReadAgentRuns} />
          <TabsContent value={view.tab}>
            <CommentLinkProvider
              projectKey={projectKey}
              sequenceNumber={sequenceNumber}
              highlightedId={highlightedId}
            >
              {content}
            </CommentLinkProvider>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
