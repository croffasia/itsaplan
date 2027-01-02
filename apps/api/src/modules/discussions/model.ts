import { t } from 'elysia';
import { ActivityPayloadResponse } from '#shared/activity';
import { CommentReactionResponse } from '#modules/issues/model';

export const DiscussionKind = t.Union([
  t.Literal('issue'),
  t.Literal('document'),
  t.Literal('initiative'),
]);

export const discussionParams = t.Object({ kind: DiscussionKind, id: t.Numeric() });

export const workspaceDiscussionsParams = t.Object({ workspaceId: t.Numeric() });

const cursor = t.Optional(
  t.String({ description: 'The nextCursor of the page before; absent for the first page.' }),
);

export const listDiscussionsQuery = t.Object({
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  cursor,
  search: t.Optional(t.String({ maxLength: 200 })),
});

export const discussionMessagesQuery = t.Object({
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  cursor,
});

export const readDiscussionBody = t.Optional(
  t.Object({ through: t.Optional(t.Integer({ minimum: 1, maximum: 2_147_483_647 })) }),
);

export const followDiscussionBody = t.Object({ following: t.Boolean() });

const Person = t.Object({ id: t.String(), name: t.String(), image: t.Nullable(t.String()) });

// Where the object opens: an issue by its project and number, a page by its project or team
// (neither for a page of the workspace), an initiative by its id alone.
const Place = {
  projectRef: t.Nullable(t.String()),
  teamRef: t.Nullable(t.String()),
  sequenceNumber: t.Nullable(t.Number()),
};

export const DiscussionListItemResponse = t.Object({
  kind: DiscussionKind,
  id: t.Number(),
  title: t.String(),
  // The issue's key ("MKT-42"); the page's emoji.
  key: t.Nullable(t.String()),
  icon: t.Nullable(t.String()),
  // The issue's column, and the initiative's status.
  stateType: t.Nullable(t.String()),
  stateColor: t.Nullable(t.String()),
  status: t.Nullable(t.String()),
  ...Place,
  lastMessage: t.Object({
    authorName: t.Nullable(t.String()),
    authorImage: t.Nullable(t.String()),
    agent: t.Boolean(),
    body: t.String(),
    createdAt: t.String(),
  }),
  unread: t.Number(),
});

export const DiscussionPageResponse = t.Object({
  items: t.Array(DiscussionListItemResponse),
  nextCursor: t.Nullable(t.String()),
});

export const DiscussionUnreadResponse = t.Object({ unread: t.Number() });

export const DiscussionResponse = t.Object({
  kind: DiscussionKind,
  id: t.Number(),
  title: t.String(),
  key: t.Nullable(t.String()),
  icon: t.Nullable(t.String()),
  ...Place,
  // The project of an issue or a page, and the team of a team's page, by id.
  projectId: t.Nullable(t.Number()),
  teamId: t.Nullable(t.Number()),
  // The issue's column; null for the rest.
  state: t.Nullable(t.Object({ name: t.String(), color: t.String(), stateType: t.String() })),
  // The initiative's status; null for the rest.
  status: t.Nullable(t.String()),
  priority: t.Nullable(t.String()),
  // The issue's assignee, the initiative's owner, the page's owner or author.
  person: t.Nullable(Person),
  // The issue's due date, the initiative's target date, when the page was last edited.
  date: t.Nullable(t.String()),
  // The start of the description or of the page, as plain text.
  text: t.String(),
  archived: t.Boolean(),
  // The people who follow the discussion.
  participants: t.Array(Person),
  // The comments the viewer can read in it, those of an initiative's issues included.
  comments: t.Number(),
  // The page's threads on selected text not resolved yet; 0 for an issue or an initiative.
  openThreads: t.Number(),
  following: t.Boolean(),
  canComment: t.Boolean(),
  canCommentInternally: t.Boolean({
    description: 'Whether the viewer may write internal comments, which only an issue has.',
  }),
  canAttach: t.Boolean({
    description: "Whether the viewer may add files to the object, which a message's files go to.",
  }),
});

export const DiscussionMessageResponse = t.Object({
  id: t.String(),
  type: t.Union([t.Literal('comment'), t.Literal('event')]),
  // The comment behind the message: an issue's or an initiative's, or a page's.
  commentId: t.Nullable(t.Number()),
  documentCommentId: t.Nullable(t.String()),
  createdAt: t.String(),
  editedAt: t.Nullable(t.String()),
  author: t.Object({
    id: t.Nullable(t.String()),
    name: t.Nullable(t.String()),
    image: t.Nullable(t.String()),
    agent: t.Boolean(),
  }),
  body: t.Nullable(t.String()),
  internal: t.Boolean({ description: 'An internal comment on an issue.' }),
  replyTo: t.Nullable(
    t.Object({ id: t.String(), authorName: t.Nullable(t.String()), body: t.String() }),
  ),
  // The text of the page a thread of comments is about.
  quote: t.Nullable(t.String()),
  // When such a thread was resolved, and by whom.
  resolved: t.Nullable(t.Object({ at: t.String(), byName: t.Nullable(t.String()) })),
  reactions: t.Array(CommentReactionResponse),
  // In an initiative's discussion, the issue a message comes from, with the reader's rights on it.
  issue: t.Nullable(
    t.Object({
      id: t.Number(),
      identifier: t.String(),
      projectRef: t.String(),
      canComment: t.Boolean({
        description: 'Whether you may reply to and react to this comment.',
      }),
      canAttach: t.Boolean({ description: 'Whether you may attach files to this issue.' }),
    }),
  ),
  action: t.Nullable(t.String()),
  payload: t.Nullable(ActivityPayloadResponse),
  // On a page edit: the version before the session, its last version and how many blocks of
  // the page changed. Null on other messages and where the viewer may not read either version.
  edit: t.Nullable(t.Object({ from: t.Number(), to: t.Number(), blocks: t.Number() })),
});

export const DiscussionMessagePageResponse = t.Object({
  items: t.Array(DiscussionMessageResponse),
  readThrough: t.Nullable(t.Number()),
  nextCursor: t.Nullable(t.String()),
});
