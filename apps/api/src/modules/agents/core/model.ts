import { t } from 'elysia';

import { pageQueryFields, pageResponse } from '#shared/pagination';
import { valueListQuery } from '#shared/schemas';
import { agentRunTrigger, agentExecutionState, runContextTokens, runReceivedAt } from '../model';

export { agentParams, homeAgentParams, projectAgentParams } from '../model';

export const threadParams = t.Object({
  projectKey: t.String(),
  agentId: t.Numeric(),
  threadId: t.String(),
});

export const homeThreadParams = t.Object({ agentId: t.Numeric(), threadId: t.String() });

// Body of the interactive run endpoints. threadId continues a conversation when the
// agent has memory enabled; omit it to start a new thread (the id used is returned in
// the response).
export const runBody = t.Object({
  prompt: t.String({ minLength: 1, description: 'Message to send the agent.' }),
  threadId: t.Optional(
    t.String({ description: 'Thread id from an earlier run, to continue that conversation.' }),
  ),
});

// A username is a short handle used to address the agent; keep it URL/mention safe.
const username = t.String({
  minLength: 1,
  maxLength: 64,
  pattern: '^[a-zA-Z0-9._-]+$',
  description: 'Mention handle. It cannot start or end with a dot or a dash.',
});

// The reasoning effort levels the provider SDKs share (see runtime/index.ts).
const reasoningEffort = t.Union([t.Literal('low'), t.Literal('medium'), t.Literal('high')]);

// Internal-agent model configuration, all optional so a config can be filled in
// over time. Ignored (stored as null/empty) for an external agent.
const configFields = {
  modelCredentialId: t.Optional(
    t.Nullable(
      t.Number({
        description:
          'LLM credential id from ' +
          'list_integration_credentials. An internal agent needs it to run.',
      }),
    ),
  ),
  model: t.Optional(
    t.Nullable(
      t.String({
        description: "Model id from list_provider_models, such as 'claude-sonnet-5'.",
      }),
    ),
  ),
  instructions: t.Optional(t.Nullable(t.String({ description: "The agent's system prompt." }))),
  tools: t.Optional(
    t.Array(t.String(), {
      description:
        'Built-in action keys to grant, from list_ai_agent_tools. Grant integration tools with ' +
        'set_ai_agent_configured_tools.',
    }),
  ),
  temperature: t.Optional(t.Nullable(t.Number())),
  reasoningEffort: t.Optional(
    t.Nullable(reasoningEffort, {
      description:
        'How much a reasoning model thinks before it answers. null uses the provider default.',
    }),
  ),
  maxSteps: t.Optional(t.Nullable(t.Integer({ description: 'Max tool-call steps per run.' }))),
  runTimeoutSec: t.Optional(
    t.Nullable(
      t.Integer({
        minimum: 1,
        description:
          'Seconds a run may take before it stops as failed. null ' +
          'uses the instance maximum, which also caps this value.',
      }),
    ),
  ),
  memoryEnabled: t.Optional(
    t.Boolean({ description: 'Keep conversation memory across a thread.' }),
  ),
  memoryLastMessages: t.Optional(
    t.Nullable(t.Integer({ minimum: 1, description: 'How many recent messages to recall.' })),
  ),
  triggerOnMention: t.Optional(t.Boolean({ description: 'Run when @-mentioned in a comment.' })),
  triggerOnAssign: t.Optional(t.Boolean({ description: 'Run when assigned to an issue.' })),
  chatEnabled: t.Optional(
    t.Boolean({
      description:
        'Allow chat with the agent. When off, the agent still ' +
        'runs on a mention, a delegation or a schedule. Default true.',
    }),
  ),
  fieldTriggers: t.Optional(
    t.Array(
      t.Object({
        fieldId: t.Integer(),
        delaySec: t.Integer({ minimum: 0, maximum: 86400 }),
      }),
      {
        description:
          'Member custom fields from list_custom_fields. Setting the agent in one starts a run ' +
          'after delaySec seconds. Other fields are ignored.',
      },
    ),
  ),
  delegationDelaySec: t.Optional(
    t.Integer({
      minimum: 0,
      maximum: 86400,
      description: 'Seconds a delegation run waits before the agent may pick it up.',
    }),
  ),
  projectIds: t.Optional(
    t.Array(t.Integer(), {
      description:
        'Team projects the agent works in, from list_projects. Replaces the whole set, or for ' +
        'someone who is not a team owner or manager the projects they are a member of. ' +
        'Projects of another team are refused. The agent joins with the ' +
        'default role. Change it per project with set_member_role.',
    }),
  ),
  runnerScope: t.Optional(
    t.Union([t.Literal('owner'), t.Literal('team')], {
      description:
        "Runs an external agent's runner gets: 'owner' only the creator's, 'team' any member's.",
    }),
  ),
  invocationUrl: t.Optional(
    t.Nullable(
      t.String({
        minLength: 1,
        maxLength: 2048,
        description:
          "HTTPS URL that gets an external agent's runs and chat messages as signed POSTs, in " +
          'place of a runner. null returns the agent to a runner. Ignored for an internal agent.',
      }),
    ),
  ),
};

// An agent DTO (AiAgentRow from the service).
export const AiAgentResponse = t.Object({
  id: t.Number(),
  teamId: t.Number(),
  projects: t.Array(
    t.Object({ id: t.Number(), key: t.String(), ref: t.String(), name: t.String() }),
    {
      description: 'The projects of the team the agent works in, only those you reach.',
    },
  ),
  userId: t.String(),
  name: t.String(),
  username: t.String(),
  image: t.Nullable(t.String()),
  kind: t.Union([t.Literal('external'), t.Literal('internal')]),
  modelCredentialId: t.Nullable(t.Number()),
  model: t.Nullable(t.String()),
  instructions: t.Nullable(t.String()),
  tools: t.Array(t.String()),
  temperature: t.Nullable(t.Number()),
  reasoningEffort: t.Nullable(reasoningEffort),
  maxSteps: t.Nullable(t.Number()),
  runTimeoutSec: t.Nullable(t.Number()),
  memoryEnabled: t.Boolean(),
  memoryLastMessages: t.Nullable(t.Number()),
  triggerOnMention: t.Boolean(),
  triggerOnAssign: t.Boolean(),
  chatEnabled: t.Boolean(),
  fieldTriggers: t.Array(t.Object({ fieldId: t.Number(), name: t.String(), delaySec: t.Number() })),
  delegationDelaySec: t.Number(),
  ownerUserId: t.Nullable(t.String()),
  ownerName: t.Nullable(t.String()),
  runnerScope: t.Union([t.Literal('owner'), t.Literal('team')]),
  lastSeenAt: t.Nullable(t.String()),
  invocationUrl: t.Nullable(t.String()),
  createdAt: t.String(),
  apiKeyStart: t.Nullable(t.String()),
  modelProvider: t.Nullable(t.String()),
  actionCount: t.Number(),
  skillCount: t.Number(),
  toolCount: t.Number(),
  canManage: t.Boolean({
    description:
      'Whether you may act on the agent as a whole: rotate its key, edit or delete it, set its ' +
      'tools or skills, and read, rotate or test its invocation secret. Takes running the team ' +
      'or being a member of every project the agent works in; each action also needs its role ' +
      'permission.',
  }),
});

// createAgent's result: the agent plus its one-time API key secret (null for an
// internal agent, which has no key).
export const CreateAgentResponse = t.Object({
  agent: AiAgentResponse,
  apiKey: t.Nullable(t.String()),
});

// The new API key secret returned once by regenerate-key.
export const RegenerateKeyResponse = t.Object({ apiKey: t.String() });

export const apiRunBody = t.Object({
  prompt: t.String({ minLength: 1, description: 'The task for the agent.' }),
});

export const QueuedApiRunResponse = t.Object({
  runId: t.Number({ description: 'Read it with get_agent_run.' }),
  status: t.Literal('queued'),
  retryAfterSeconds: t.Number({ description: 'Seconds to wait before reading the run.' }),
});

// One row of an agent's run history (AgentRunRow from run-queue).
export const AgentRunResponse = t.Object({
  id: t.Number(),
  status: t.String(),
  executionState: agentExecutionState,
  trigger: agentRunTrigger,
  issueId: t.Nullable(t.Number()),
  issueIdentifier: t.Nullable(t.String()),
  issueTitle: t.Nullable(t.String()),
  documentId: t.Nullable(t.Number()),
  documentTitle: t.Nullable(t.String()),
  initiativeId: t.Nullable(t.Number()),
  initiativeTitle: t.Nullable(t.String()),
  prompt: t.String(),
  attempts: t.Number(),
  lastError: t.Nullable(t.String()),
  output: t.Nullable(t.String()),
  contextTokens: runContextTokens,
  receivedAt: runReceivedAt,
  nextAttemptAt: t.String(),
  createdAt: t.String(),
});

// One page of an agent's runs (AgentRunPage from run-queue).
export const AgentRunPageResponse = t.Object({
  items: t.Array(AgentRunResponse),
  nextCursor: t.Nullable(t.Number()),
});

// One chat thread in the caller's history (ChatThreadSummary).
export const ChatThreadResponse = t.Object({
  id: t.String(),
  agentId: t.Number(),
  title: t.Nullable(t.String()),
  cliSessionId: t.Nullable(
    t.String({
      description:
        "The coding agent session an external agent's runner keeps for this thread on its " +
        'own machine. Always null for an internal agent, which runs in this process.',
    }),
  ),
  contextTokens: t.Optional(
    t.Nullable(
      t.Number({
        description:
          'The tokens the last completed answer of this thread read and wrote, which is ' +
          'the size of its context. Absent while no answer has completed; null where the ' +
          'agent reports no counts that can be read as a context size.',
      }),
    ),
  ),
  favorite: t.Boolean({ description: 'Whether the caller starred this conversation.' }),
  snippet: t.Optional(
    t.String({ description: 'Search only: the text around the match in a message.' }),
  ),
  match: t.Optional(
    t.Union([t.Literal('title'), t.Literal('user'), t.Literal('assistant')], {
      description:
        "Search only: where the match was found — the title, the member's message, or the agent's reply.",
    }),
  ),
  createdAt: t.String(),
  updatedAt: t.String(),
});

// One piece of a message (ChatPart): a stretch of text, or a tool the agent called
// between two of them, with what it was given and what it answered where the agent
// reported them.
const ChatPartResponse = t.Union([
  t.Object({ type: t.Literal('text'), text: t.String() }),
  t.Object({
    type: t.Literal('tool'),
    toolCallId: t.String(),
    toolName: t.String(),
    args: t.Optional(t.String()),
    result: t.Optional(t.String()),
  }),
]);

// One page of a chat thread's transcript (ChatMessagePage).
export const ChatMessagesResponse = t.Object({
  items: t.Array(
    t.Object({
      id: t.String(),
      role: t.Union([t.Literal('user'), t.Literal('assistant')]),
      parts: t.Array(ChatPartResponse),
      createdAt: t.String(),
      stopped: t.Optional(t.Boolean()),
    }),
  ),
  nextPage: t.Nullable(t.Number()),
});

export const AiAgentListResponse = t.Array(AiAgentResponse);

export const HomeChatAccessResponse = t.Object({
  chat: t.Boolean(),
  createTeamIds: t.Array(t.Number()),
});

// An agent to chat with from the home page (HomeChatAgentRow): what the chat shows of it,
// the projects the chat works in, and the team and workspace that group the picker.
export const HomeChatAgentListResponse = t.Array(
  t.Composite([
    t.Pick(AiAgentResponse, [
      'id',
      'teamId',
      'projects',
      'name',
      'username',
      'image',
      'kind',
      'model',
      'modelProvider',
      'chatEnabled',
      'memoryEnabled',
      'invocationUrl',
      'lastSeenAt',
      'ownerUserId',
      'runnerScope',
    ]),
    t.Object({ teamName: t.String(), workspaceId: t.Number(), workspaceName: t.String() }),
  ]),
);

// What a screen needs to name an agent, for a member who may not read its configuration.
export const ProjectAgentListResponse = t.Array(
  t.Pick(AiAgentResponse, ['id', 'name', 'image', 'kind', 'model']),
);

// Agent ids in the order a new chat offers them.
export const ChatAgentRankingResponse = t.Array(t.Number());

// One page of a caller's chat threads (ChatThreadPage).
export const ChatThreadListResponse = t.Object({
  items: t.Array(ChatThreadResponse),
  nextPage: t.Nullable(t.Number()),
});

export const createAgentBody = t.Object({
  name: t.String({ minLength: 1 }),
  username,
  kind: t.Union([t.Literal('external'), t.Literal('internal')], {
    description: "'external' gets an API key. 'internal' runs in-process and needs a model config.",
  }),
  ...configFields,
});

export const updateAgentBody = t.Object({
  name: t.Optional(t.String({ minLength: 1 })),
  username: t.Optional(username),
  ...configFields,
});

// The team agent list, optionally narrowed to the agents working in one project.
export const agentListQuery = t.Object({
  projectId: t.Optional(t.Numeric({ description: 'Only the agents working in this project.' })),
});

// An agent is kept when its team is in `teamIds` or it works in a project of `projectIds`.
const workspaceAgentScopeFields = {
  teamIds: valueListQuery(
    '[1-9][0-9]{0,8}',
    'Comma-separated team ids: the agents of these teams, as well as those of `projectIds`.',
  ),
  projectIds: valueListQuery(
    '[1-9][0-9]{0,8}',
    'Comma-separated project ids: the agents working in one of them, as well as those of ' +
      '`teamIds`. Every agent of the workspace you read when both are left out.',
  ),
};

export const workspaceAgentOptionsQuery = t.Object(workspaceAgentScopeFields);

export const workspaceAgentPageQuery = t.Object({
  search: t.Optional(
    t.String({ maxLength: 200, description: "Text to find in the agent's name, handle or model." }),
  ),
  kind: valueListQuery('(internal|external)', 'Comma-separated: internal, external.'),
  trigger: valueListQuery(
    '(mention|delegation|field)',
    'Comma-separated: mention, delegation, field (being set into a member custom field).',
  ),
  provider: valueListQuery(
    '[A-Za-z0-9_.:-]{1,60}',
    'Comma-separated model providers, from list_workspace_ai_agent_providers.',
  ),
  newProjects: valueListQuery(
    '(on|off)',
    'Comma-separated: on, the agents their team adds to its new projects; off, the others.',
  ),
  ...workspaceAgentScopeFields,
  ...pageQueryFields,
});

export const AiAgentPageResponse = pageResponse(AiAgentResponse);

export const AgentProviderOptionsResponse = t.Array(
  t.Object({ key: t.String(), label: t.String() }),
);

export const setAgentProjectsBody = t.Object({
  projectIds: t.Array(t.Integer(), {
    description:
      'Team projects the agent works in. Replaces the whole set, or for someone who is not a ' +
      'team owner or manager the projects they are a member of. The agent joins with the ' +
      'default role. Change it per project with set_member_role.',
  }),
});

export const runsQuery = t.Object({
  before: t.Optional(t.Numeric()),
  limit: t.Optional(t.Numeric()),
});

export const renameThreadBody = t.Object({
  title: t.String({ minLength: 1, maxLength: 80, description: 'New title of the conversation.' }),
});

// Both the thread list and a thread's transcript are read a page at a time.
export const threadPageQuery = t.Object({ page: t.Optional(t.Numeric({ minimum: 0 })) });

// The history list also searches and shows the starred conversations. `favorites` is a
// group of its own: it is not paginated and ignores the page.
export const threadListQuery = t.Object({
  page: t.Optional(t.Numeric({ minimum: 0 })),
  q: t.Optional(
    t.String({
      description:
        'Case-insensitive substring, matched against the thread title and the message text of ' +
        'both roles. Shorter than two characters searches nothing.',
    }),
  ),
  favorites: t.Optional(
    t.Boolean({ description: 'Return the starred conversations instead of the page.' }),
  ),
});

// The reads of the chat outside a project cover every workspace of the caller, or one.
export const homeChatQuery = t.Object({
  workspaceId: t.Optional(
    t.Numeric({ minimum: 1, multipleOf: 1, description: 'Only the agents of this workspace.' }),
  ),
});

export const homeThreadListQuery = t.Object({
  ...threadListQuery.properties,
  ...homeChatQuery.properties,
});

// The trace of one run of an internal agent (TraceSummary from runtime/traces).
export const AgentTraceResponse = t.Object({
  traceId: t.String(),
  name: t.String(),
  status: t.String({ description: "How the run ended: 'success', 'error' or 'running'." }),
  startedAt: t.String(),
  endedAt: t.Nullable(t.String()),
  durationMs: t.Nullable(t.Number()),
  projectId: t.Nullable(t.Number()),
  runId: t.Nullable(
    t.Number({
      description:
        'The queued run this traced, as listed by the run history. Null for a trace of the ' +
        'chat, which is queued nowhere.',
    }),
  ),
  trigger: t.Nullable(agentRunTrigger),
  issueId: t.Nullable(t.Number()),
  sessionUrl: t.Nullable(
    t.String({
      description:
        "A codex:// link to the session an external agent's attempt worked in. Null when " +
        'the attempt reported no session.',
    }),
  ),
  truncated: t.Boolean({
    description:
      "Whether an external agent's runner reported more events than the trace keeps, so " +
      'its last steps are missing.',
  }),
});

export const AgentTracePageResponse = pageResponse(AgentTraceResponse);

// One step of a trace: the run itself, a model call, or a tool call (TraceSpan).
export const AgentTraceSpanResponse = t.Object({
  spanId: t.String(),
  parentSpanId: t.Nullable(t.String()),
  name: t.String(),
  type: t.String({
    description:
      "Mastra's span type: 'agent_run' for the run, 'model_generation' and its " +
      "'model_step' and 'model_inference' spans for the model, 'model_chunk' for what the " +
      "model wrote, 'tool_call' for a tool.",
  }),
  status: t.String(),
  startedAt: t.String(),
  endedAt: t.Nullable(t.String()),
  durationMs: t.Nullable(t.Number()),
  input: t.Any(),
  output: t.Any(),
  error: t.Any(),
  attributes: t.Any({
    description:
      'What the step itself reports: the model and its token counts for a model call, the ' +
      'arguments for a tool call.',
  }),
});

export const AgentTraceDetailResponse = t.Object({
  trace: AgentTraceResponse,
  spans: t.Array(AgentTraceSpanResponse),
});

export const tracesQuery = t.Object({
  projectId: t.Optional(t.Numeric()),
  ...pageQueryFields,
});

export const traceParams = t.Object({
  teamId: t.Numeric(),
  agentId: t.Numeric(),
  traceId: t.String(),
});

// --- Agent analytics -------------------------------------------------------------

// Cost is in USD, and null where the price table names no such provider and model —
// the panel shows the tokens without an amount rather than a wrong one.
const usageFields = {
  inputTokens: t.Number(),
  outputTokens: t.Number(),
  cost: t.Nullable(t.Number()),
};

const totalsFields = { runs: t.Number(), errors: t.Number(), ...usageFields };

const AgentAnalyticsTotals = t.Object(totalsFields);

export const AgentAnalyticsResponse = t.Object({
  from: t.String(),
  to: t.String(),
  totals: AgentAnalyticsTotals,
  previous: AgentAnalyticsTotals,
  models: t.Array(
    t.Object({ provider: t.String(), model: t.String(), calls: t.Number(), ...usageFields }),
  ),
  agents: t.Array(t.Object({ agentId: t.Number(), name: t.String(), ...totalsFields })),
  projects: t.Array(t.Object({ projectId: t.Number(), name: t.String(), ...totalsFields })),
  teams: t.Array(t.Object({ teamId: t.Number(), name: t.String(), ...totalsFields })),
  tokensPerDay: t.Array(t.Object({ day: t.String(), ...usageFields })),
});

export const TeamAgentAnalyticsResponse = t.Composite([
  AgentAnalyticsResponse,
  t.Object({
    readableProjects: t.Array(t.Object({ projectId: t.Number(), name: t.String() }), {
      description:
        'The projects of the team the caller reads the figures of: what `projectIds` takes.',
    }),
  }),
]);

// The window, in days back from now. The same number of days before it is read as
// well, which is what every headline figure is compared against.
const analyticsDays = t.Optional(t.Numeric({ minimum: 1, maximum: 365 }));

export const workspaceAnalyticsQuery = t.Object({ days: analyticsDays });

export const analyticsQuery = t.Object({
  days: analyticsDays,
  projectIds: t.Optional(
    t.String({
      pattern: '^[1-9][0-9]{0,8}(,[1-9][0-9]{0,8})*$',
      maxLength: 5000,
      description: 'Comma-separated project ids of the team; narrows the figures to them.',
    }),
  ),
});
