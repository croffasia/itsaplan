import { t } from 'elysia';

import type { ThreadMatch } from './chat-history';

// Shared by every route in the domain that addresses an agent by its id. An agent
// belongs to a team, so that is where it is addressed.
export const agentParams = t.Object({
  teamId: t.Numeric(),
  agentId: t.Numeric({ description: 'Agent id from list_ai_agents.' }),
});

// The same, for the routes that act on an agent inside one project of its team: a
// chat, and a run of an internal agent.
export const projectAgentParams = t.Object({
  projectKey: t.String(),
  agentId: t.Numeric({ description: 'Agent id from list_ai_agents.' }),
});

// The same, for the routes of a chat held outside any project, from the home page.
export const homeAgentParams = t.Object({ agentId: t.Numeric() });

// What started a run, in the run history and in the queue a runner drains.
export const agentRunTrigger = t.Union([
  t.Literal('mention'),
  t.Literal('delegation'),
  t.Literal('field'),
  t.Literal('schedule'),
  t.Literal('manual'),
  t.Literal('status'),
  t.Literal('event'),
  t.Literal('api'),
  t.Literal('approval'),
  t.Literal('email'),
]);

export type AgentRunTrigger = typeof agentRunTrigger.static;

// The token counts of one run, in the agent's run history and in a schedule's. Shared
// by both listings, which return the same runs under different filters.
export const runContextTokens = t.Optional(
  t.Number({
    description:
      'The tokens the last model call of this run read and wrote. Absent for a run that ' +
      'finished before this was recorded and for one whose agent reports no counts.',
  }),
);

export const runReceivedAt = t.Nullable(
  t.String({
    description:
      "When the agent first took the run. Null for a run an external agent never received, as one its endpoint refused, and for an internal agent's run.",
  }),
);

// What the last model call of an answer read, cache included, and what it wrote, as a
// runner reports it. Left out by a command that reported nothing about it, which leaves
// the counts already stored; null where the command reports none a context size can be
// read from. Shared by the chat result and the run result, which report the same thing.
export const contextUsageBody = t.Optional(
  t.Nullable(
    t.Object({
      inputTokens: t.Integer({ minimum: 0 }),
      outputTokens: t.Integer({ minimum: 0 }),
    }),
  ),
);

// A coding agent session a runner reports, which a later run or chat message hands back for
// the runner to resume. The runner passes it to its command as an argument, so it cannot
// start with a dash and read as an option. Shared by the chat and the run result.
export const reportedSessionId = (description: string) =>
  t.Optional(t.String({ maxLength: 200, pattern: '^[A-Za-z0-9][A-Za-z0-9._:-]*$', description }));

// The transcript of a chat, shared by both kinds of agent: an internal agent's
// conversations are held by the runtime's memory, an external agent's by the feed its
// runner drains, and the routes serving them return these shapes either way.

// One chat thread in the history list. `cliSessionId` belongs to an external agent's
// threads, where a runner keeps the session; an internal agent runs here and has none.
// `contextTokens` is the size of the conversation's context after its last completed
// answer: absent while no answer has completed, null where the agent reports no counts
// that can be read as one.
// `favorite` is the star the caller put on the conversation. `snippet` and `match` are
// set by a search: the text around the hit, and where it was found.
export type ChatThreadSummary = {
  id: string;
  agentId: number;
  title: string | null;
  cliSessionId: string | null;
  contextTokens?: number | null;
  favorite: boolean;
  snippet?: string;
  match?: ThreadMatch;
  createdAt: string;
  updatedAt: string;
};

// One piece of a message, in the order the agent produced it: what it wrote, and the
// tools it called between one stretch of text and the next. A call carries what it was
// given and what it answered where those are known — an agent that reports neither
// leaves both unset.
export type ChatPart =
  | { type: 'text'; text: string }
  | {
      type: 'tool';
      toolCallId: string;
      toolName: string;
      args?: string;
      result?: string;
    };

// One message of a conversation. Only user and assistant turns are returned; a tool
// turn is folded into the parts of the turn that called it. `stopped` marks an answer
// the member ended part-way.
export type ChatMessageDTO = {
  id: string;
  role: 'user' | 'assistant';
  parts: ChatPart[];
  createdAt: string;
  stopped?: boolean;
};

export type ChatMessagePage = {
  items: ChatMessageDTO[];
  nextPage: number | null;
};

export type ChatThreadPage = {
  items: ChatThreadSummary[];
  nextPage: number | null;
};

export const agentExecutionState = t.Union([
  t.Literal('queued'),
  t.Literal('running'),
  t.Literal('success'),
  t.Literal('failed'),
  t.Literal('canceled'),
]);

// External agent runs and chats are carried by AG-UI events (https://docs.ag-ui.com):
// the runner reports what its coding agent produces as this event stream, and the
// browser is served the same events. The schemas below are the subset the UI needs,
// with the field names the protocol defines, so a runner that already speaks AG-UI
// needs no translation. Lifecycle ids are optional here because the server knows the
// thread and the answer they belong to; everything else is required as specified.

// The longest text delta accepted in one event. A runner buffers its output rather
// than sending a request per token, and this bounds how much one event may carry.
const DELTA_LIMIT = 12_000;

// The longest arguments or result accepted for one tool call. Cutting one breaks the JSON
// the chat indents and highlights, so the limit only catches an outsized call: the runner
// and `chat-parts.ts` keep its start and its end.
export const TOOL_TEXT_LIMIT = 32_000;

// The longest error accepted in a RUN_ERROR event and kept for a failed run or answer.
export const ERROR_LIMIT = 2000;

// AG-UI's own field: when the runner made the event, in milliseconds on its clock. The
// runner sends events in batches, and the stamps keep the steps of one batch apart.
const stamp = { timestamp: t.Optional(t.Number({ minimum: 0 })) };

const RunStartedEvent = t.Object({
  ...stamp,
  type: t.Literal('RUN_STARTED'),
  threadId: t.Optional(t.String()),
  runId: t.Optional(t.String()),
});

const RunFinishedEvent = t.Object({
  ...stamp,
  type: t.Literal('RUN_FINISHED'),
  threadId: t.Optional(t.String()),
  runId: t.Optional(t.String()),
});

const RunErrorEvent = t.Object({
  ...stamp,
  type: t.Literal('RUN_ERROR'),
  message: t.String({ maxLength: ERROR_LIMIT }),
  code: t.Optional(t.String({ maxLength: 200 })),
});

const TextMessageStartEvent = t.Object({
  ...stamp,
  type: t.Literal('TEXT_MESSAGE_START'),
  messageId: t.String({ maxLength: 200 }),
  role: t.Literal('assistant'),
});

const TextMessageContentEvent = t.Object({
  ...stamp,
  type: t.Literal('TEXT_MESSAGE_CONTENT'),
  messageId: t.String({ maxLength: 200 }),
  delta: t.String({ maxLength: DELTA_LIMIT }),
});

const TextMessageEndEvent = t.Object({
  ...stamp,
  type: t.Literal('TEXT_MESSAGE_END'),
  messageId: t.String({ maxLength: 200 }),
});

const ThinkingTextMessageStartEvent = t.Object({
  ...stamp,
  type: t.Literal('THINKING_TEXT_MESSAGE_START'),
  messageId: t.String({ maxLength: 200 }),
});

const ThinkingTextMessageContentEvent = t.Object({
  ...stamp,
  type: t.Literal('THINKING_TEXT_MESSAGE_CONTENT'),
  messageId: t.String({ maxLength: 200 }),
  delta: t.String({ maxLength: DELTA_LIMIT }),
});

const ThinkingTextMessageEndEvent = t.Object({
  ...stamp,
  type: t.Literal('THINKING_TEXT_MESSAGE_END'),
  messageId: t.String({ maxLength: 200 }),
});

const ToolCallStartEvent = t.Object({
  ...stamp,
  type: t.Literal('TOOL_CALL_START'),
  toolCallId: t.String({ maxLength: 200 }),
  toolCallName: t.String({ maxLength: 200 }),
  parentMessageId: t.Optional(t.String({ maxLength: 200 })),
});

const ToolCallArgsEvent = t.Object({
  ...stamp,
  type: t.Literal('TOOL_CALL_ARGS'),
  toolCallId: t.String({ maxLength: 200 }),
  delta: t.String({ maxLength: TOOL_TEXT_LIMIT }),
});

const ToolCallEndEvent = t.Object({
  ...stamp,
  type: t.Literal('TOOL_CALL_END'),
  toolCallId: t.String({ maxLength: 200 }),
});

const ToolCallResultEvent = t.Object({
  ...stamp,
  type: t.Literal('TOOL_CALL_RESULT'),
  messageId: t.String({ maxLength: 200 }),
  toolCallId: t.String({ maxLength: 200 }),
  content: t.String({ maxLength: TOOL_TEXT_LIMIT }),
  role: t.Optional(t.Literal('tool')),
});

// The tokens one model call read and wrote, which a runner reports so the call is priced
// like an internal agent's. inputTokens includes the tokens read from cache, as Mastra counts
// them. The model is the provider's id for it and the provider a models.dev id, which is how
// the price table names them; either is left out where the command does not report it.
const tokenCount = t.Integer({ minimum: 0, maximum: 1_000_000_000 });
const CustomUsageEvent = t.Object({
  ...stamp,
  type: t.Literal('CUSTOM'),
  name: t.Literal('usage'),
  value: t.Object({
    provider: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
    model: t.Optional(t.String({ minLength: 1, maxLength: 200 })),
    inputTokens: tokenCount,
    outputTokens: tokenCount,
    cacheReadTokens: t.Optional(tokenCount),
    cacheWriteTokens: t.Optional(tokenCount),
  }),
});

export const AgUiEvent = t.Union([
  RunStartedEvent,
  RunFinishedEvent,
  RunErrorEvent,
  TextMessageStartEvent,
  TextMessageContentEvent,
  TextMessageEndEvent,
  ThinkingTextMessageStartEvent,
  ThinkingTextMessageContentEvent,
  ThinkingTextMessageEndEvent,
  ToolCallStartEvent,
  ToolCallArgsEvent,
  ToolCallEndEvent,
  ToolCallResultEvent,
  CustomUsageEvent,
]);

export type AgUiEventBody = typeof AgUiEvent.static;
