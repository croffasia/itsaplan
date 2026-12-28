import { AnswerStream, UsageReader } from './agui';
import {
  RequestError,
  isTransientEventError,
  waitForKeyLimit,
  type Client,
  type Run,
} from './client';
import type { RunnerConfig } from './config';
import { execute } from './execute';
import { usableSession } from './presets';

// `stop` is aborted when the server says someone stopped the run, on the events report
// here or on the heartbeat. The server has already ended the run by then, so the command
// is killed and nothing more is reported for it.
export async function runTask(
  config: RunnerConfig,
  client: Client,
  run: Run,
  stop: AbortController,
) {
  let offset = 0;
  // Reported once: repeating it on every batch is a field the server has to ignore.
  let sessionReported = run.sessionId != null;
  const stream = new AnswerStream(
    config.outputFormat,
    `run-${run.id}`,
    String(run.id),
    async (events) => {
      if (!run.traceEvents || stop.signal.aborted) return;
      const started = stream.startedSession();
      const session = config.outputFormat === 'codex-jsonl' ? started : null;
      const sessionId =
        session && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session)
          ? session
          : undefined;
      const cliSessionId =
        sessionReported || sessionId ? undefined : (usableSession(started) ?? undefined);
      if (await client.runEvents(run, offset, events, sessionId, cliSessionId)) stop.abort();
      if (sessionId || cliSessionId) sessionReported = true;
      offset += events.length;
    },
    { thinking: run.thinkingEvents === true, usage: run.usageEvents === true },
  );
  const usage = new UsageReader(config.outputFormat);
  const timer = setInterval(() => {
    void stream.flush().catch(() => {});
  }, 500);
  try {
    const outcome = await execute(
      config,
      {
        prompt: run.prompt,
        systemPrompt: run.systemPrompt,
        sessionId: run.sessionId ?? null,
        env: {
          ITSAPLAN_RUN_ID: String(run.id),
          ITSAPLAN_TRIGGER: run.trigger,
          ITSAPLAN_SYSTEM_PROMPT: run.systemPrompt,
          ITSAPLAN_ISSUE: run.issueIdentifier ?? '',
          ITSAPLAN_ISSUE_ID: run.issueId == null ? '' : String(run.issueId),
        },
      },
      {
        onData: (chunk) => {
          usage.write(chunk);
          stream.write(chunk);
        },
        signal: stop.signal,
      },
    );
    clearInterval(timer);
    usage.end();
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (attempt > 1) await stream.flush();
        else if (outcome.status === 'success') await stream.finish();
        else await stream.fail(outcome.error ?? 'The command failed');
        break;
      } catch (error) {
        const transient = isTransientEventError(error);
        if (transient && attempt === 1) {
          await waitForKeyLimit(error);
          continue;
        }
        // A single event may still exceed the proxy's limit. The run reports its answer separately.
        if (!transient && !(error instanceof RequestError && error.status === 413)) throw error;
        console.error(
          `Run ${run.id}: trace upload failed; reporting the command result: ${String(error)}`,
        );
        break;
      }
    }
    if (stop.signal.aborted) return outcome;
    // Sent whole: the instance's answer limit decides how much of it is saved. The session
    // is reported so a later run of the same thread can resume it.
    const sessionId = usableSession(stream.startedSession() ?? run.sessionId);
    await client.report(run.id, {
      ...outcome,
      output: stream.answer(),
      ...(run.traceEvents && { attempt: run.attempts }),
      usage: usage.value(),
      ...(sessionId && { sessionId }),
    });
    return outcome;
  } finally {
    clearInterval(timer);
  }
}
