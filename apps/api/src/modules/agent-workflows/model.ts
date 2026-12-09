import { t } from 'elysia';
import { pageQueryFields, pageResponse } from '#shared/pagination';

export const TRIGGER_TYPES = ['manual', 'schedule', 'issue_event', 'webhook'] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

// The issue and comment events an issue_event trigger can start on.
export const WORKFLOW_ISSUE_EVENTS = [
  'issue.created',
  'issue.updated',
  'issue.assigned',
  'issue.state_changed',
  'issue.label_changed',
  'comment.created',
] as const;

const nodeId = t.String({ minLength: 1, maxLength: 64 });
const position = t.Object({ x: t.Number(), y: t.Number() });

export const TriggerNode = t.Object({
  id: nodeId,
  type: t.Literal('trigger'),
  position,
  data: t.Object({
    name: t.String({ maxLength: 120 }),
    trigger: t.UnionEnum([...TRIGGER_TYPES]),
    cron: t.Optional(t.String({ maxLength: 120 })),
    events: t.Optional(t.Array(t.UnionEnum([...WORKFLOW_ISSUE_EVENTS]), { maxItems: 10 })),
    // Set by the api on save; shown only to those who may edit the workflow.
    webhookToken: t.Optional(t.String({ maxLength: 128 })),
  }),
});

export const StepNode = t.Object({
  id: nodeId,
  type: t.Literal('step'),
  position,
  data: t.Object({
    name: t.String({ maxLength: 120 }),
    agentId: t.Nullable(t.Number()),
    task: t.String({ maxLength: 10_000 }),
  }),
});

export const WorkflowEdge = t.Object({
  id: t.String({ minLength: 1, maxLength: 160 }),
  source: nodeId,
  target: nodeId,
  // 'next' passes the work on; 'back' lets the source step return it to an earlier step.
  kind: t.UnionEnum(['next', 'back']),
  maxRounds: t.Optional(t.Integer({ minimum: 1, maximum: 10 })),
});

export const WorkflowGraph = t.Object({
  nodes: t.Array(t.Union([TriggerNode, StepNode]), { maxItems: 60 }),
  edges: t.Array(WorkflowEdge, { maxItems: 120 }),
});

export type WorkflowGraph = typeof WorkflowGraph.static;
export type TriggerNode = typeof TriggerNode.static;
export type StepNode = typeof StepNode.static;

const status = t.UnionEnum(['active', 'paused'], { default: undefined });

export const workflowParams = t.Object({
  projectKey: t.String(),
  workflowId: t.Numeric(),
});

export const workflowRunParams = t.Object({
  projectKey: t.String(),
  workflowId: t.Numeric(),
  runId: t.Numeric(),
});

export const createWorkflowBody = t.Object({
  name: t.String({ minLength: 1, maxLength: 120 }),
  graph: t.Optional(WorkflowGraph),
});

export const updateWorkflowBody = t.Object({
  name: t.Optional(t.String({ minLength: 1, maxLength: 120 })),
  status: t.Optional(status),
  graph: t.Optional(WorkflowGraph),
});

export const startWorkflowBody = t.Object({
  triggerNodeId: t.Optional(nodeId),
  input: t.Optional(t.String({ maxLength: 20_000 })),
  issueId: t.Optional(t.Number()),
});

export const WorkflowResponse = t.Object({
  id: t.Number(),
  name: t.String(),
  status: t.String(),
  graph: WorkflowGraph,
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const WorkflowListResponse = t.Array(
  t.Object({
    id: t.Number(),
    name: t.String(),
    status: t.String(),
    triggers: t.Array(t.UnionEnum([...TRIGGER_TYPES]), { description: 'Each kind once.' }),
    stepCount: t.Number(),
    lastRun: t.Nullable(t.Object({ status: t.String(), createdAt: t.String() })),
    updatedAt: t.String(),
  }),
);

export const WorkflowRunSummary = t.Object({
  id: t.Number(),
  status: t.String(),
  triggerNodeId: t.String(),
  triggerType: t.String(),
  issueId: t.Nullable(t.Number()),
  issueIdentifier: t.Nullable(t.String()),
  error: t.Nullable(t.String()),
  createdAt: t.String(),
  finishedAt: t.Nullable(t.String()),
});

export const runPageQuery = t.Object({ ...pageQueryFields });
export const WorkflowRunPage = pageResponse(WorkflowRunSummary);

export const WorkflowRunStep = t.Object({
  id: t.Number(),
  nodeId: t.String(),
  name: t.String(),
  agentId: t.Nullable(t.Number()),
  agentName: t.Nullable(t.String()),
  round: t.Number(),
  status: t.String(),
  agentRunId: t.Nullable(t.Number()),
  task: t.String(),
  input: t.String(),
  notes: t.Nullable(t.String()),
  output: t.Nullable(t.String()),
  error: t.Nullable(t.String()),
  inputTokens: t.Number(),
  outputTokens: t.Number(),
  cost: t.Nullable(t.Number()),
  createdAt: t.String(),
  finishedAt: t.Nullable(t.String()),
});

export const WorkflowRunDetail = t.Composite([
  WorkflowRunSummary,
  t.Object({ input: t.String(), steps: t.Array(WorkflowRunStep) }),
]);

export type WorkflowRunStep = typeof WorkflowRunStep.static;

export const hookParams = t.Object({ token: t.String({ minLength: 16, maxLength: 128 }) });
