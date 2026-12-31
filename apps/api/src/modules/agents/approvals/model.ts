import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';
import { idListQuery } from '#shared/schemas';
import { ToolEffectSchema } from '../tools/model';

export const approvalParams = t.Object({
  approvalId: t.Numeric({ description: 'Request id from a needs_approval answer.' }),
});

const PersonResponse = t.Object({
  id: t.String(),
  name: t.String(),
  image: t.Nullable(t.String()),
});

export const PersonListResponse = t.Array(PersonResponse);

const ContentResponse = t.Object({
  of: t.String(),
  count: t.Number(),
  stays: t.Optional(t.Boolean({ description: 'Left in place when the object is deleted.' })),
});

const StateResponse = t.Object({ name: t.String(), type: t.String(), color: t.String() });

const SubjectCardResponse = t.Object({
  id: t.Nullable(t.Union([t.Number(), t.String()]), {
    description: 'Null for an object the action creates.',
  }),
  name: t.String(),
  projectId: t.Optional(t.Nullable(t.Number())),
  key: t.Optional(t.String()),
  state: t.Optional(StateResponse),
  color: t.Optional(t.String()),
  icon: t.Optional(t.Nullable(t.String())),
  text: t.Optional(t.String({ description: 'The first lines of what is written in it.' })),
  person: t.Optional(t.Nullable(PersonResponse)),
  place: t.Optional(t.String({ description: 'Where it is, such as the issue of a comment.' })),
  priority: t.Optional(t.Nullable(t.String())),
  start: t.Optional(t.Nullable(t.String())),
  end: t.Optional(t.Nullable(t.String())),
  progress: t.Optional(
    t.Object({ completed: t.Number(), canceled: t.Number(), total: t.Number() }),
  ),
  minutes: t.Optional(t.Number()),
  bytes: t.Optional(t.Number()),
  isOwner: t.Optional(t.Boolean()),
  contents: t.Optional(t.Array(ContentResponse)),
  subtasks: t.Optional(
    t.Array(
      t.Object({
        id: t.Number(),
        name: t.String(),
        key: t.String(),
        state: StateResponse,
        person: t.Nullable(PersonResponse),
        priority: t.Nullable(t.String()),
      }),
      { description: 'The first 10 right under an issue to delete or archive.' },
    ),
  ),
  notes: t.Optional(
    t.Array(t.Array(t.Any()), {
      description: 'The notes of a canvas: x, y, width, height and color of each.',
    }),
  ),
  noteChanges: t.Optional(
    t.Array(
      t.Object({
        kind: t.UnionEnum(['added', 'changed', 'removed', 'linked', 'unlinked']),
        count: t.Number(),
        texts: t.Array(t.String(), { description: 'The texts of the first of these notes.' }),
      }),
    ),
  ),
});

const SubjectResponse = t.Object({
  kind: t.String(),
  effect: t.UnionEnum(['create', 'change', 'archive', 'delete']),
  cards: t.Array(SubjectCardResponse, {
    description: 'The objects. Up to 5 for an action on many.',
  }),
  total: t.Number(),
  others: t.Optional(t.Array(t.String(), { description: 'The names of those with no card.' })),
  contents: t.Optional(t.Array(ContentResponse)),
  covers: t.Array(t.String(), { description: 'The arguments the cards already tell.' }),
  before: t.Record(t.String(), t.Any(), {
    description: 'What the arguments change, by argument.',
  }),
  beforeRefs: t.Record(t.String(), t.String()),
});

export const ApprovalResponse = t.Object({
  id: t.Number(),
  status: t.UnionEnum(['pending', 'approved', 'rejected', 'canceled'], {
    description:
      "canceled: before anyone decided, the agent's run was stopped, its chat was deleted, the " +
      'object moved to another project or the agent stopped waiting for it.',
  }),
  title: t.String(),
  action: t.String(),
  args: t.Record(t.String(), t.Any(), { description: 'What the action is called with.' }),
  isCut: t.Boolean({
    description:
      'True when a long text of args is given by its start only. Read the request by its id for ' +
      'more of it.',
  }),
  refs: t.Record(t.String(), t.String(), {
    description: 'The names of what the arguments point at by id, by argument.',
  }),
  subject: t.Nullable(SubjectResponse, {
    description: 'What the action changes, as it was when the agent asked.',
  }),
  commentId: t.Nullable(t.String(), {
    description: 'The comment the agent told people of the request in.',
  }),
  agent: t.Object({
    id: t.Number(),
    username: t.String(),
    name: t.String(),
    image: t.Nullable(t.String()),
  }),
  teamId: t.Number(),
  project: t.Nullable(t.Object({ id: t.Number(), name: t.String(), ref: t.String() })),
  issue: t.Nullable(
    t.Object({
      id: t.Number(),
      identifier: t.String(),
      title: t.String(),
      state: t.Nullable(StateResponse),
    }),
  ),
  runId: t.Nullable(t.Number()),
  channel: t.Nullable(t.Object({ id: t.Number(), name: t.Nullable(t.String()) }), {
    description: 'Null for the Agents channel.',
  }),
  requestedBy: t.Nullable(PersonResponse, { description: 'The person the agent worked for.' }),
  assignee: t.Nullable(PersonResponse),
  decidedBy: t.Nullable(PersonResponse),
  decidedAt: t.Nullable(t.String()),
  comment: t.Nullable(t.String()),
  result: t.Nullable(
    t.String({
      description:
        'What the approved action answered, or why it failed. Null while it is being done, and ' +
        'after a call that was cut off (`isCutOff`). For a person it is empty once the action ' +
        'succeeded: the answer can hold a secret of the agent.',
    }),
  ),
  failed: t.Boolean(),
  isCutOff: t.Boolean({
    description:
      'True for an approved action that never answered, as when the api restarted while it ran. ' +
      'Whether it was done is unknown.',
  }),
  canDecide: t.Boolean(),
  canOpen: t.Boolean({
    description:
      'False for a request you see only because a comment you read tells of it: what the agent ' +
      'sent is left out.',
  }),
  createdAt: t.String(),
});

export const ApprovalListResponse = t.Object({
  items: t.Array(ApprovalResponse),
  nextCursor: t.Nullable(t.Number()),
});

const scopeFields = {
  workspaceId: t.Optional(t.Numeric()),
  projectIds: idListQuery('Comma-separated project ids: only the requests of these projects.'),
  teamIds: idListQuery(
    'Comma-separated team ids: besides those of projectIds, the requests of these teams that are ' +
      'about no project.',
  ),
};

const channel = t.Optional(
  t.Union([t.Literal('agents'), t.Numeric()], {
    description: "'agents' for the Agents channel, or a channel id.",
  }),
);

export const listApprovalsQuery = t.Object({
  ...scopeFields,
  // UnionEnum would make the first value the default.
  state: t.Optional(t.Union([t.Literal('open'), t.Literal('decided')])),
  mine: t.Optional(t.BooleanString({ description: 'Only the requests that wait for you.' })),
  issueId: t.Optional(
    t.Numeric({ description: 'The requests about the issue, and those its comments tell of.' }),
  ),
  documentId: t.Optional(t.Numeric()),
  initiativeId: t.Optional(t.Numeric()),
  noteBoardId: t.Optional(t.Numeric()),
  runId: t.Optional(t.Numeric()),
  agentId: t.Optional(t.Numeric()),
  channel,
  limit: t.Optional(t.Numeric({ minimum: 1, maximum: 100 })),
  cursor: t.Optional(t.Numeric()),
});

export const countApprovalsQuery = t.Object({
  ...scopeFields,
  issueId: t.Optional(
    t.Numeric({ description: 'The requests about the issue, and those its comments tell of.' }),
  ),
  documentId: t.Optional(t.Numeric()),
  channel,
});

export const ApprovalCountResponse = t.Object({
  mine: t.Number({ description: 'The open requests that wait for you.' }),
  all: t.Number({ description: 'Every open request you can read.' }),
  total: t.Number({ description: 'The open and the decided requests you can read.' }),
});

export const decideBody = t.Object({
  approve: t.Boolean(),
  comment: t.Optional(t.String({ maxLength: 5000 })),
});

export const assignBody = t.Object({ userId: t.String({ minLength: 1 }) });

const ApprovalActionResponse = t.Object({
  action: t.String(),
  title: t.String(),
  description: t.String(),
  group: t.String({
    description: "'app', an integration key, or the source of the team's own tools.",
  }),
  groupLabel: t.Nullable(t.String()),
  effect: ToolEffectSchema,
  ask: t.Boolean({ description: 'Whether a person approves the action before it is done.' }),
});

export const ApprovalActionPageResponse = pageResponse(ApprovalActionResponse);
export const ApprovalActionOptionsResponse = t.Array(ApprovalActionResponse);

export const approvalActionsQuery = t.Object({
  search: t.Optional(t.String({ maxLength: 200 })),
  group: t.Optional(t.String({ maxLength: 1000, description: 'Comma-separated groups.' })),
  ...pageQueryFields,
});

export const setApprovalActionsBody = t.Object({
  actions: t.Array(t.String({ minLength: 1, maxLength: 200 }), { minItems: 1, maxItems: 500 }),
  ask: t.Boolean(),
});
