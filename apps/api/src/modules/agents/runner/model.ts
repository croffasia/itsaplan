import { t } from 'elysia';
import { agentRunTrigger, contextUsageBody, AgUiEvent, reportedSessionId } from '../model';

// The run handed to a runner (RunnerRun from the service). `prompt` is the framed
// task, `systemPrompt` the instructions about the run itself; a runner passes the
// first on stdin and the second to whatever its command calls a system prompt.
export const RunnerRunResponse = t.Object({
  id: t.Number(),
  trigger: agentRunTrigger,
  prompt: t.String(),
  systemPrompt: t.String(),
  attempts: t.Number(),
  traceEvents: t.Boolean(),
  thinkingEvents: t.Boolean({
    description:
      'Always true. The server accepts THINKING_TEXT_MESSAGE_* events in the run transcript; ' +
      'an older one omits the field and refuses the whole batch that holds one.',
  }),
  usageEvents: t.Boolean({
    description:
      'Always true. The server accepts the CUSTOM `usage` event, one per model call with its ' +
      'model and tokens, which prices the run; an older one refuses the whole batch that holds one.',
  }),
  issueId: t.Nullable(t.Number()),
  issueIdentifier: t.Nullable(t.String()),
  requester: t.Nullable(
    t.Object(
      { userId: t.String() },
      {
        description:
          'The person who asked for the run. For a run another agent started, the person who ' +
          'started the chain. Null when nobody did, as in a scheduled run.',
      },
    ),
  ),
  sessionId: t.Nullable(
    t.String({
      description:
        'The coding agent session to resume, which an earlier run of the same thread reported. ' +
        'Null starts a new session.',
    }),
  ),
});

// The claim result. The run is wrapped so an empty queue is an explicit null rather
// than an empty body.
export const ClaimResponse = t.Object({ run: t.Nullable(RunnerRunResponse) });

export const runParams = t.Object({ runId: t.Numeric() });

export const heartbeatBody = t.Optional(
  t.Object({ attempt: t.Optional(t.Integer({ minimum: 1 })) }),
);

export const resultBody = t.Object({
  attempt: t.Optional(t.Integer({ minimum: 1 })),
  status: t.Union([t.Literal('success'), t.Literal('failed')], {
    description: 'Whether the run completed or failed.',
  }),
  output: t.Optional(t.Nullable(t.String({ description: 'What the run produced, for history.' }))),
  error: t.Optional(t.Nullable(t.String({ description: 'Why the run failed.' }))),
  usage: contextUsageBody,
  sessionId: reportedSessionId(
    'The session the run worked in, so a later run that continues the same thread resumes it.',
  ),
});

export const runEventsBody = t.Object({
  attempt: t.Integer({ minimum: 1 }),
  offset: t.Integer({ minimum: 0 }),
  events: t.Array(AgUiEvent, { minItems: 1, maxItems: 200 }),
  sessionId: t.Optional(t.String({ format: 'uuid' })),
  cliSessionId: reportedSessionId(
    'The coding agent session the attempt started, stored on the run before it ends so a stopped run can still be resumed.',
  ),
});
// `canceled` is how a stop reaches the runner: on the calls it already makes, so the server
// needs no connection to the operator's machine.
const canceled = t.Boolean({
  description: 'Someone stopped the run: kill the command and report nothing more.',
});
export const RunAckResponse = t.Object({ canceled });
export const RunEventsAck = t.Object({ nextOffset: t.Number(), truncated: t.Boolean(), canceled });
