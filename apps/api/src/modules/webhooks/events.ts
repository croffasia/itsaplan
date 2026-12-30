import type { WebhookEventDefinition, WebhookEventType } from './service';

export type WebhookEventShape = Pick<WebhookEventDefinition, 'action' | 'type'>;

// Who caused the event. An agent acts through its own bot user, so a user id is an
// agent when an ai_agent row points at it. A system write has no user: it carries
// the system's name ('GitHub', 'Auto-archive'), or null for an unnamed one.
export interface WebhookActor {
  type: 'human' | 'agent' | 'system';
  id: string | null;
  name: string | null;
}

// The body a webhook is sent. It follows Linear's webhook envelope: top-level action, type,
// actor, data, plus createdAt and webhookTimestamp (epoch ms). `event` is our extension, and
// it carries the granular event type. organizationId is left out, because there is no
// organization concept.
export function webhookBody(
  { action, type }: WebhookEventShape,
  event: string,
  actor: WebhookActor,
  data: unknown,
  at: Date,
  webhookId: number,
) {
  return {
    action,
    type,
    event,
    actor,
    createdAt: at.toISOString(),
    data,
    webhookTimestamp: at.getTime(),
    webhookId,
  };
}

export const EXAMPLE_ACTOR: WebhookActor = {
  type: 'human',
  id: 'Jf8mQ2vX0bN7sLk1',
  name: 'Maya Chen',
};
export const EXAMPLE_AT = new Date('2026-01-15T10:24:07.512Z');

// The examples carry every key a real payload has; the payload tests compare the keys.
const issue = {
  id: 4821,
  projectId: 7,
  sequenceNumber: 142,
  identifier: 'WEB-142',
  typeId: 3,
  initiative: null,
  cycle: null,
  assigneeUserId: 'Jf8mQ2vX0bN7sLk1',
  delegateUserId: null,
  createdByUserId: 'Jf8mQ2vX0bN7sLk1',
  columnId: 28,
  parentId: null,
  title: 'Checkout fails on Safari 17',
  description: 'The pay button does nothing after the card form loads.',
  priority: 'high',
  estimatePoints: 3,
  estimateMinutes: null,
  loggedMinutes: 0,
  startDate: null,
  dueDate: '2026-01-22',
  position: 12000,
  createdAt: '2026-01-14T16:02:11.404Z',
  updatedAt: '2026-01-15T10:24:07.512Z',
  archivedAt: null,
  statusSince: '2026-01-14T16:02:11.404Z',
  shareToken: null,
  shareExtended: false,
  shareExpiresAt: null,
  labelIds: [9],
  fieldValues: [],
  source: null,
  url: 'https://plan.example.com/acme/web/issue/WEB-142',
  state: { id: 28, name: 'Todo', type: 'unstarted' },
  assignee: { id: 'Jf8mQ2vX0bN7sLk1', name: 'Maya Chen' },
  delegate: null,
  issueType: { id: 3, name: 'Bug' },
  labels: [{ id: 9, name: 'frontend', color: '#3b82f6' }],
};

const comment = {
  id: 90312,
  issueId: 4821,
  kind: 'comment',
  replyToId: null,
  actorUserId: 'Jf8mQ2vX0bN7sLk1',
  actorName: 'Maya Chen',
  actorSource: null,
  body: 'Reproduced on 17.2.',
  internal: false,
  action: null,
  payload: null,
  createdAt: '2026-01-15T10:24:07.512Z',
  editedAt: null,
  reactions: [],
  repositoryComment: null,
  url: 'https://plan.example.com/acme/web/issue/WEB-142#comment-90312',
  issue: {
    id: 4821,
    identifier: 'WEB-142',
    title: 'Checkout fails on Safari 17',
    url: 'https://plan.example.com/acme/web/issue/WEB-142',
  },
};

const documentComment = {
  id: '6f1c2a8e-4b7d-4e0a-9d3f-2c5b8a1e7f40',
  documentId: 312,
  parentId: null,
  authorId: 'Jf8mQ2vX0bN7sLk1',
  authorName: 'Maya Chen',
  body: 'Should the limit apply per workspace?',
  quote: 'Each account gets 100 requests a minute.',
  resolvedAt: null,
  createdAt: '2026-01-15T10:24:07.512Z',
  updatedAt: '2026-01-15T10:24:07.512Z',
  url: 'https://plan.example.com/acme/web/WEB/docs/312?comment=6f1c2a8e-4b7d-4e0a-9d3f-2c5b8a1e7f40',
  document: {
    id: 312,
    title: 'Rate limits',
    url: 'https://plan.example.com/acme/web/WEB/docs/312',
  },
};

const agentRun = {
  id: 5530,
  status: 'success',
  trigger: 'delegation',
  agent: { id: 4, userId: 'aG7tR1pW9cK3mZq5', username: 'reviewer', name: 'Reviewer' },
  projectId: 7,
  issueId: 4821,
  issueIdentifier: 'WEB-142',
  documentId: null,
  initiativeId: null,
  scheduleId: null,
  error: null,
  attempts: 1,
  inputTokens: 18240,
  outputTokens: 1312,
  createdAt: '2026-01-15T10:20:02.006Z',
  startedAt: '2026-01-15T10:20:03.441Z',
  finishedAt: '2026-01-15T10:24:07.512Z',
};

// The action/type pair cannot tell the assigned, state_changed and label_changed variants
// apart, because all of them are an issue update; `event` in the body carries the granular one.
export const CORE_WEBHOOK_EVENTS: Record<
  WebhookEventType,
  Omit<WebhookEventDefinition, 'event'>
> = {
  'issue.created': { group: 'issue', action: 'create', type: 'Issue', example: issue },
  'issue.updated': { group: 'issue', action: 'update', type: 'Issue', example: issue },
  'issue.deleted': { group: 'issue', action: 'remove', type: 'Issue', example: issue },
  'issue.assigned': { group: 'issue', action: 'update', type: 'Issue', example: issue },
  'issue.state_changed': {
    group: 'issue',
    action: 'update',
    type: 'Issue',
    example: {
      ...issue,
      columnId: 31,
      statusSince: '2026-01-15T10:24:07.512Z',
      state: { id: 31, name: 'In review', type: 'started' },
    },
  },
  'issue.label_changed': {
    group: 'issue',
    action: 'update',
    type: 'Issue',
    example: { ...issue, labelChange: { added: [{ id: 9, name: 'frontend' }], removed: [] } },
  },
  'issue.link_changed': { group: 'issue', action: 'update', type: 'Issue', example: issue },
  'comment.created': { group: 'comment', action: 'create', type: 'Comment', example: comment },
  'comment.updated': {
    group: 'comment',
    action: 'update',
    type: 'Comment',
    example: { ...comment, editedAt: '2026-01-15T10:31:40.118Z' },
  },
  'comment.deleted': { group: 'comment', action: 'remove', type: 'Comment', example: comment },
  'document_comment.created': {
    group: 'document_comment',
    action: 'create',
    type: 'DocumentComment',
    example: documentComment,
  },
  'document_comment.updated': {
    group: 'document_comment',
    action: 'update',
    type: 'DocumentComment',
    example: { ...documentComment, updatedAt: '2026-01-15T10:31:40.118Z' },
  },
  'document_comment.deleted': {
    group: 'document_comment',
    action: 'remove',
    type: 'DocumentComment',
    example: documentComment,
  },
  'agent_run.finished': {
    group: 'agent_run',
    action: 'update',
    type: 'AgentRun',
    example: agentRun,
  },
};
