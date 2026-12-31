import { t } from 'elysia';
import { PG_INT_MAX } from '#shared/lib';
import { idListQuery } from '#shared/schemas';

export const notificationParams = t.Object({ id: t.Numeric() });

const NotificationResponse = t.Object({
  id: t.Number(),
  type: t.String(),
  actorUserId: t.Nullable(t.String()),
  actorName: t.Nullable(t.String()),
  actorImage: t.Nullable(t.String()),
  readAt: t.Nullable(t.String()),
  snoozedUntil: t.Nullable(t.String()),
  createdAt: t.String(),
  issueId: t.Nullable(t.Number()),
  issueSeq: t.Nullable(t.Number()),
  issueTitle: t.Nullable(t.String()),
  issueStateType: t.Nullable(t.String()),
  issueCommentId: t.Nullable(t.Number()),
  documentId: t.Nullable(t.Number()),
  documentTitle: t.Nullable(t.String()),
  documentIcon: t.Nullable(t.String()),
  documentCommentId: t.Nullable(t.String()),
  workspaceId: t.Number(),
  projectId: t.Nullable(t.Number()),
  projectKey: t.Nullable(t.String()),
  projectName: t.Nullable(t.String()),
  documentTeamId: t.Nullable(
    t.Number({ description: 'The team of a page that is in no project; null otherwise.' }),
  ),
  documentTeamName: t.Nullable(t.String()),
  initiativeId: t.Nullable(
    t.Number({ description: 'The initiative a comment event is about; null otherwise.' }),
  ),
  initiativeTitle: t.Nullable(t.String()),
  fromState: t.Nullable(t.String()),
  toState: t.Nullable(t.String()),
  reactionEmoji: t.Nullable(t.String()),
  joinRequestId: t.Nullable(
    t.Number({ description: 'The request to join the workspace a join_request event is about.' }),
  ),
});

export const NotificationPageResponse = t.Object({
  items: t.Array(NotificationResponse),
  nextCursor: t.Nullable(t.Object({ ts: t.String(), id: t.Number() })),
});

export const UnreadCountResponse = t.Object({ unread: t.Number() });

// How many rows the bulk read-all and delete routes touched.
export const AffectedCountResponse = t.Object({ count: t.Number() });

const projectIdsQuery = idListQuery(
  'Comma-separated project ids: only the notifications of these projects.',
);

const teamIdsQuery = idListQuery(
  "Comma-separated team ids: the notifications of these teams' own Docs, besides those of projectIds.",
);

const workspaceIdQuery = t.Optional(
  t.Numeric({
    minimum: 1,
    description:
      'Only the notifications of this workspace: of its projects and of its team and workspace Docs.',
  }),
);

export const listNotificationsQuery = t.Object({
  limit: t.Optional(
    t.Numeric({ minimum: 1, maximum: 100, multipleOf: 1, description: '1-100. Default 30.' }),
  ),
  cursor: t.Optional(t.String({ description: 'nextCursor from the previous page.' })),
  types: t.Optional(t.String({ description: 'Comma-separated notification types.' })),
  from: t.Optional(t.String({ description: 'Actor user id.' })),
  projectId: t.Optional(t.Numeric({ minimum: 1, maximum: PG_INT_MAX, multipleOf: 1 })),
  projectIds: projectIdsQuery,
  teamIds: teamIdsQuery,
  workspaceId: workspaceIdQuery,
  includeRead: t.Optional(t.String({ description: "'false' hides read. Default true." })),
  includeSnoozed: t.Optional(t.String({ description: "'true' shows snoozed. Default false." })),
});

export const unreadCountQuery = t.Object({
  projectId: t.Optional(
    t.Numeric({
      minimum: 1,
      maximum: PG_INT_MAX,
      multipleOf: 1,
      description: 'Scope the count to one project.',
    }),
  ),
  projectIds: projectIdsQuery,
  teamIds: teamIdsQuery,
  workspaceId: workspaceIdQuery,
});

export const markAllReadBody = t.Optional(
  t.Object({
    projectId: t.Optional(t.Number()),
    projectIds: t.Optional(
      t.Array(t.Integer({ minimum: 1 }), {
        minItems: 1,
        description: 'Only the notifications of these projects.',
      }),
    ),
    teamIds: t.Optional(
      t.Array(t.Integer({ minimum: 1 }), {
        minItems: 1,
        description: "The notifications of these teams' own Docs, besides those of projectIds.",
      }),
    ),
    workspaceId: t.Optional(
      t.Integer({ minimum: 1, description: 'Only the notifications of this workspace.' }),
    ),
    types: t.Optional(
      t.Array(
        t.Union([
          t.Literal('assigned'),
          t.Literal('mentioned'),
          t.Literal('commented'),
          t.Literal('state_changed'),
          t.Literal('reacted'),
          t.Literal('join_request'),
        ]),
        { minItems: 1 },
      ),
    ),
    from: t.Optional(t.String()),
    includeRead: t.Optional(t.Boolean()),
    includeSnoozed: t.Optional(t.Boolean()),
  }),
);

export const deleteNotificationsQuery = t.Object({
  scope: t.Optional(
    t.Union(
      [t.Literal('all'), t.Literal('read'), t.Literal('read-completed'), t.Literal('completed')],
      {
        description:
          'Which notifications to delete. Default read. completed deletes read and unread ' +
          'notifications on completed or canceled issues; read-completed keeps only read ones.',
      },
    ),
  ),
  projectId: t.Optional(
    t.Numeric({
      minimum: 1,
      maximum: PG_INT_MAX,
      multipleOf: 1,
      description: 'Scope the delete to one project.',
    }),
  ),
  projectIds: projectIdsQuery,
  teamIds: teamIdsQuery,
  workspaceId: workspaceIdQuery,
  types: t.Optional(t.String()),
  from: t.Optional(t.String()),
  includeRead: t.Optional(t.String()),
  includeSnoozed: t.Optional(t.String()),
});

export const setNotificationReadBody = t.Optional(t.Object({ read: t.Optional(t.Boolean()) }));

export const snoozeNotificationBody = t.Object({ until: t.Nullable(t.String()) });
