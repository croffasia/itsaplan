import { AnswerStream, UsageReader } from './agui';
import {
  RequestError,
  isTransientEventError,
  waitForKeyLimit,
  type Client,
  type Run,
} from './client';
import { presetOf, type RunnerConfig } from './config';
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
  const runAttempt = async (activeSessionId: string | null, holdFlushUntilWork: boolean) => {
    let offset = 0;
    // Reported once: repeating it on every batch is a field the server has to ignore.
    let sessionReported = activeSessionId != null;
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
      // Wait for real work before sending events so a failed resume can restart cleanly at offset 0.
      if (!holdFlushUntilWork || stream.hasWork()) void stream.flush().catch(() => {});
    }, 500);
    try {
      const outcome = await execute(
        config,
        {
          prompt: run.prompt,
          systemPrompt: run.systemPrompt,
          sessionId: activeSessionId,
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
      usage.end();
      return { outcome, stream, usage, activeSessionId };
    } finally {
      clearInterval(timer);
    }
  };

  const canFallback = run.sessionId != null && presetOf(config) != null;
  let attempt = await runAttempt(run.sessionId ?? null, canFallback);
  const hasWork = attempt.stream.hasWork(true);
  // Codex prints `thread.started` even on a temporary failure such as a usage limit, and
  // prints only stderr when the session is missing. Claude Code repeats the requested id
  // on a missing session's `result`, so this check applies only to Codex.
  const openedSession =
    config.outputFormat === 'codex-jsonl' && attempt.stream.startedSession() != null;
  if (
    canFallback &&
    attempt.outcome.status === 'failed' &&
    !attempt.outcome.timedOut &&
    !stop.signal.aborted &&
    !hasWork &&
    !openedSession
  ) {
    attempt = await runAttempt(null, false);
  }
  const { status, error } = attempt.outcome;
  for (let flushAttempt = 1; flushAttempt <= 2; flushAttempt++) {
    try {
      if (flushAttempt > 1) await attempt.stream.flush();
      else if (status === 'success') await attempt.stream.finish();
      else await attempt.stream.fail(error ?? 'The command failed');
      break;
    } catch (flushError) {
      const transient = isTransientEventError(flushError);
      if (transient && flushAttempt === 1) {
        await waitForKeyLimit(flushError);
        continue;
      }
      // A single event may still exceed the proxy's limit. The run reports its answer separately.
      if (!transient && !(flushError instanceof RequestError && flushError.status === 413))
        throw flushError;
      console.error(
        `Run ${run.id}: trace upload failed; reporting the command result: ${String(flushError)}`,
      );
      break;
    }
  }
  if (stop.signal.aborted) return attempt.outcome;
  // Sent whole: the instance's answer limit decides how much of it is saved. A failed run
  // reports only a session it actually started, so a missing session is not echoed back.
  const sessionId = usableSession(
    attempt.stream.startedSession() ?? (status === 'success' ? attempt.activeSessionId : null),
  );
  await client.report(run.id, {
    status,
    ...(error !== undefined && { error }),
    output: attempt.stream.answer(),
    ...(run.traceEvents && { attempt: run.attempts }),
    usage: attempt.usage.value(),
    ...(sessionId && { sessionId }),
  });
  return attempt.outcome;
}
