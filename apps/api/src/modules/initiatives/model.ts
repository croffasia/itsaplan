import { t } from 'elysia';
import { isoDate, PrioritySchema } from '#shared/schemas';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { ActivityPayloadResponse } from '#shared/activity';
import { BurnupDto } from '#modules/analytics/model';
import { ColumnTimes, Count } from '#modules/cycles/model';
import { CommentReactionResponse, ISSUE_TEXT_LIMIT } from '#modules/issues/model';

// The initiative lifecycle enum, validated at the edge so an invalid value is a
// 400 (not a Postgres CHECK violation → 500). Mirrors the DB check constraint.
const InitiativeStatus = t.Union([
  t.Literal('proposed'),
  t.Literal('planned'),
  t.Literal('active'),
  t.Literal('completed'),
  t.Literal('canceled'),
]);

export const initiativeParams = t.Object({ initiativeId: t.Numeric() });

export const workspaceInitiativesParams = t.Object({ workspaceId: t.Numeric() });

const filterQueryFields = {
  status: t.Optional(
    t.String({
      description: 'Comma-separated: proposed, planned, active, completed, canceled. Omit for all.',
    }),
  ),
  search: t.Optional(t.String({ description: 'Matches the title.' })),
  owner: t.Optional(
    t.String({ description: 'Comma-separated owner user ids; "none" for no owner.' }),
  ),
  priority: t.Optional(
    t.String({ description: 'Comma-separated: urgent, high, medium, low, none.' }),
  ),
  label: t.Optional(
    t.String({ description: 'Comma-separated label ids: any of them; "none" for no label.' }),
  ),
  health: t.Optional(
    t.String({ description: 'Comma-separated: on_track, at_risk, off_track, none.' }),
  ),
  team: t.Optional(
    t.String({
      pattern: '^(none|\\d+)(,(none|\\d+))*$',
      description: 'Comma-separated ids of the lead teams; "none" for the global initiatives.',
    }),
  ),
  sort: t.Optional(
    t.Union(
      [
        t.Literal('title'),
        t.Literal('priority'),
        t.Literal('targetDate'),
        t.Literal('startDate'),
        t.Literal('owner'),
        t.Literal('createdAt'),
        t.Literal('updatedAt'),
      ],
      { description: 'Omit for the manual order.' },
    ),
  ),
  dir: t.Optional(t.Union([t.Literal('asc'), t.Literal('desc')], { description: 'Default asc.' })),
};

// Home's lists name the projects of its scope; without them they read every initiative of
// the workspace you see.
const homeQueryFields = {
  ids: t.Optional(
    t.String({
      description:
        'Comma-separated project ids. Narrows the list to the initiatives holding their ' +
        'issues, and those their teams lead that hold no issue of the lead team’s open ' +
        'projects you read issues in.',
    }),
  ),
};

export const listInitiativesQuery = t.Object({ ...filterQueryFields, ...pageQueryFields });

const groupQueryFields = {
  group: t.Optional(
    t.Union(
      [
        t.Literal('status'),
        t.Literal('priority'),
        t.Literal('owner'),
        t.Literal('team'),
        t.Literal('label'),
        t.Literal('health'),
        t.Literal('none'),
      ],
      { description: 'What the initiatives are grouped by. Default status.' },
    ),
  ),
  pageSize: pageQueryFields.pageSize,
};

export const initiativeGroupsQuery = t.Object({
  ...filterQueryFields,
  ...groupQueryFields,
});

export const listHomeInitiativesQuery = t.Object({
  ...filterQueryFields,
  ...homeQueryFields,
  ...pageQueryFields,
});

export const homeInitiativeGroupsQuery = t.Object({
  ...filterQueryFields,
  ...homeQueryFields,
  ...groupQueryFields,
});

export const awaitingInitiativesQuery = t.Object({
  dueTo: t.String({
    format: 'date',
    description: 'The last day covered: your open initiatives with a target date on or before it.',
  }),
});

export const ownerOptionsQuery = t.Object({
  search: t.Optional(t.String({ description: 'Matches the name.' })),
});

export const initiativeLabelOptionsQuery = t.Object({
  teamId: t.Optional(t.Numeric({ description: 'The lead team of a new initiative.' })),
  initiativeId: t.Optional(
    t.Numeric({ description: 'The initiative, for its lead team and the projects of its issues.' }),
  ),
});

export const InitiativeLabelOptionsResponse = t.Object({
  labels: t.Array(
    t.Object({
      id: t.Number(),
      projectId: t.Number(),
      groupId: t.Nullable(t.Number()),
      name: t.String(),
      color: t.String(),
    }),
  ),
  groups: t.Array(
    t.Object({ id: t.Number(), projectId: t.Number(), name: t.String(), color: t.String() }),
  ),
});

export const initiativeOptionsQuery = t.Object({
  search: t.Optional(t.String({ description: 'Match by title.' })),
  include: t.Optional(
    t.String({
      description:
        'Comma-separated initiative ids. Keeps these in the list even when they are closed, or ' +
        'when only another project of the team lists them.',
    }),
  ),
});

export const linkableInitiativesQuery = t.Object({
  search: t.Optional(t.String({ maxLength: 200, description: 'Matches the title.' })),
  projectId: t.Optional(
    t.Numeric({
      description:
        "The issue's project. Without a search, the list keeps to the project's initiatives.",
    }),
  ),
});

export const searchInitiativesQuery = t.Object({
  q: t.String({
    minLength: 1,
    maxLength: 200,
    description: 'Case-insensitive substring of the title.',
  }),
  projectId: t.Optional(t.Numeric({ description: "Search only this project's initiatives." })),
});

export const InitiativeSearchHitListResponse = t.Array(
  t.Object({
    id: t.Number(),
    title: t.String(),
    workspaceId: t.Number(),
    teamId: t.Nullable(t.Number({ description: 'The lead team; null for a global initiative.' })),
  }),
);

export const initiativeFeedQuery = t.Object({
  limit: t.Optional(t.String({ description: '1-100. Default 25.' })),
  cursor: t.Optional(t.String({ description: 'nextCursor from the previous page.' })),
  changes: t.Optional(
    t.Union([t.Literal('true'), t.Literal('false')], {
      description: "'true' leaves comments out and lists only changes.",
    }),
  ),
});

const InitiativeTeamResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  ref: t.String(),
  image: t.Nullable(t.String()),
});

const InitiativeProjectResponse = t.Object({
  id: t.Number(),
  key: t.String(),
  ref: t.String(),
  name: t.String(),
});

// InitiativeRow from the service. progress is derived issue counts; health is
// computed on the fly (on_track/at_risk/off_track, or null when there is nothing
// to judge).
export const InitiativeResponse = t.Object({
  id: t.Number(),
  workspaceId: t.Number(),
  teamId: t.Nullable(
    t.Number({ description: 'The lead team; null for a global initiative of the workspace.' }),
  ),
  team: t.Nullable(InitiativeTeamResponse),
  projects: t.Array(InitiativeProjectResponse, {
    description: 'The projects holding its issues that you see.',
  }),
  title: t.String(),
  description: t.String(),
  status: t.String(),
  ownerUserId: t.Nullable(t.String()),
  owner: t.Nullable(t.Object({ id: t.String(), name: t.String(), image: t.Nullable(t.String()) })),
  priority: t.Nullable(t.String()),
  startDate: t.Nullable(t.String()),
  targetDate: t.Nullable(t.String()),
  position: t.Number(),
  createdAt: t.String(),
  updatedAt: t.String(),
  labelIds: t.Array(t.Number()),
  labels: t.Array(t.Object({ id: t.Number(), name: t.String(), color: t.String() }), {
    description: 'Its labels, by name.',
  }),
  progress: t.Object(
    { completed: t.Number(), canceled: t.Number(), total: t.Number() },
    { description: 'Of the issues you see.' },
  ),
  health: t.Nullable(t.String()),
  favorite: t.Boolean(),
  editable: t.Boolean({ description: 'Whether you may change it.' }),
  deletable: t.Boolean({ description: 'Whether you may delete it.' }),
});

export const InitiativePageResponse = pageResponse(InitiativeResponse);

export const InitiativeListResponse = t.Array(InitiativeResponse);

export const InitiativeGroupListResponse = t.Array(
  t.Object({
    key: t.String({
      description:
        'The status, priority, health, owner user id or team id the group holds, or the ' +
        'comma-separated ids of its labels, which share one name; "none" for an initiative ' +
        'without one, a global one when grouped by team; "all" without grouping.',
    }),
    items: t.Array(InitiativeResponse),
    total: t.Number({ description: 'Every initiative of the group the filter matches.' }),
  }),
);

export const InitiativeOptionListResponse = t.Array(
  t.Object({
    id: t.Number(),
    title: t.String(),
    status: t.String(),
    teamId: t.Nullable(t.Number({ description: 'The lead team; null for a global initiative.' })),
  }),
);

export const LinkableInitiativeListResponse = t.Array(
  t.Object({
    id: t.Number(),
    title: t.String(),
    status: t.String(),
    team: t.Nullable(InitiativeTeamResponse),
  }),
);

export const InitiativeOwnerOptionListResponse = t.Array(
  t.Object({
    userId: t.String(),
    name: t.String(),
    image: t.Nullable(t.String()),
    active: t.Boolean({ description: 'Only an active account may be made the owner.' }),
  }),
);

export const InitiativePermissionsResponse = t.Object({
  read: t.Boolean(),
  create: t.Boolean({ description: 'On the global initiatives, as are edit and delete.' }),
  edit: t.Boolean(),
  delete: t.Boolean(),
  createTeams: t.Array(t.Number(), {
    description: 'The teams of the workspace you create initiatives for, by id.',
  }),
});

// InitiativeFeedItemRow from activity.ts: one timeline entry, from the initiative
// itself (source 'initiative') or a linked issue (source 'issue').
const FeedItemResponse = t.Object({
  id: t.Number(),
  source: t.String(),
  kind: t.String(),
  actorUserId: t.Nullable(t.String()),
  actorName: t.Nullable(t.String()),
  body: t.Nullable(t.String()),
  action: t.Nullable(t.String()),
  payload: ActivityPayloadResponse,
  internal: t.Boolean(),
  createdAt: t.String(),
  issueId: t.Nullable(t.Number()),
  issueIdentifier: t.Nullable(t.String()),
  projectRef: t.Nullable(t.String({ description: "The issue's project." })),
  reactions: t.Array(CommentReactionResponse),
});

export const FeedPageResponse = t.Object({
  items: t.Array(FeedItemResponse),
  nextCursor: t.Nullable(t.Object({ ts: t.String(), id: t.Number() })),
});

const initiativeFields = {
  title: t.String({ minLength: 1 }),
  description: t.Optional(t.String()),
  status: t.Optional(InitiativeStatus),
  ownerUserId: t.Optional(t.Nullable(t.String({ description: 'A person of the workspace.' }))),
  priority: t.Optional(t.Nullable(PrioritySchema)),
  startDate: t.Optional(t.Nullable(isoDate())),
  targetDate: t.Optional(t.Nullable(isoDate())),
  labelIds: t.Optional(
    t.Array(t.Integer(), {
      description:
        'Label ids from get_project.labels of a project of its lead team or of a project ' +
        'holding its issues.',
    }),
  ),
};

export const createInitiativeBody = t.Object(initiativeFields);

export const createWorkspaceInitiativeBody = t.Object({
  ...initiativeFields,
  teamId: t.Optional(
    t.Nullable(
      t.Integer({
        description: 'The lead team, a team of the workspace; null for a global initiative.',
      }),
    ),
  ),
});

export const updateInitiativeBody = t.Partial(createWorkspaceInitiativeBody);

const Assignee = t.Nullable(t.String({ description: 'The assignee, null for no assignee.' }));

const ReportSummary = t.Object(
  { scope: Count, completed: Count },
  {
    description:
      'The issues linked to the initiative now, not canceled and not archived unfinished, ' +
      'and how many of them are completed.',
  },
);

export const InitiativeProgressResponse = t.Object({
  initiative: InitiativeResponse,
  summary: ReportSummary,
  burnup: BurnupDto,
});

export const InitiativeReportResponse = t.Object({
  initiativeId: t.Number(),
  summary: ReportSummary,
  burnup: BurnupDto,
  people: t.Array(t.Object({ userId: Assignee, total: Count, completed: Count })),
  labels: t.Array(t.Object({ labelId: t.Number(), total: Count, completed: Count })),
  timeInColumns: ColumnTimes,
  waiting: t.Array(
    t.Object({
      id: t.Integer(),
      projectKey: t.String(),
      sequenceNumber: t.Integer(),
      title: t.String(),
      columnId: t.Integer(),
      columnName: t.String(),
      days: t.Number({ description: 'Days in the column so far.' }),
    }),
    { description: 'Up to 5 open issues longest in a started column now.' },
  ),
  workload: t.Array(
    t.Object({
      userId: Assignee,
      points: t.Number(),
      estimateMinutes: t.Integer(),
      usualPoints: t.Nullable(t.Number()),
      usualEstimateMinutes: t.Nullable(t.Number()),
    }),
    {
      description:
        'Story points and estimate minutes per assignee of the issues. The usual values are ' +
        'always null: an initiative has no earlier scope to compare with.',
    },
  ),
  logged: t.Object({
    people: t.Array(
      t.Object({
        userId: Assignee,
        loggedMinutes: t.Integer({ description: 'Minutes logged on their issues, by anyone.' }),
        estimateMinutes: t.Integer({ description: 'The estimate of the same issues.' }),
      }),
      { description: 'Per assignee of the issues.' },
    ),
    total: t.Object({ loggedMinutes: t.Integer(), estimateMinutes: t.Integer() }),
  }),
});

const commentText = t.String({ minLength: 1, maxLength: ISSUE_TEXT_LIMIT });

export const createInitiativeCommentBody = t.Object({
  body: commentText,
  replyToId: t.Optional(t.Number({ description: 'Reply to this comment of the same initiative.' })),
});

export const updateInitiativeCommentBody = t.Object({ body: commentText });

export const initiativeCommentParams = t.Object({ commentId: t.Numeric() });

// InitiativeCommentRow from comments.ts.
export const InitiativeCommentResponse = t.Object({
  id: t.Number(),
  initiativeId: t.Number(),
  replyToId: t.Nullable(t.Number()),
  actorUserId: t.Nullable(t.String()),
  actorName: t.Nullable(t.String()),
  body: t.String(),
  createdAt: t.String(),
  editedAt: t.Nullable(t.String()),
  reactions: t.Array(CommentReactionResponse),
});
