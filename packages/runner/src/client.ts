import type { AgUiEvent, ContextUsage } from './agui';
import type { RunnerConfig } from './config';

// The agent's API key is the whole authorization: it identifies the agent, and the server
// only ever hands back that agent's work.

export interface Run {
  attempts: number;
  traceEvents?: boolean;
  id: number;
  trigger: 'mention' | 'delegation' | 'field' | 'schedule' | 'manual' | 'status' | 'event' | 'api';
  prompt: string;
  systemPrompt: string;
  issueId: number | null;
  issueIdentifier: string | null;
  // The session to resume for a run that continues its thread; absent from an older server.
  sessionId?: string | null;
  // Whether the server accepts reasoning events; absent from an older server, which
  // refuses them.
  thinkingEvents?: boolean;
  // Whether the server accepts the CUSTOM `usage` event, one per model call; absent from an
  // older server, which refuses it.
  usageEvents?: boolean;
}

// `prompt` carries the conversation so far framed into a task — unless `sessionId` is set,
// where the coding agent session already holds it and only the new message is sent. Null
// there means no session yet: start one and report the id it got.
export interface ChatMessage {
  id: number;
  // Sent back on every report, so the server refuses this runner once its lease ran out and
  // the answer was claimed again.
  attempts?: number;
  threadId: string;
  prompt: string;
  systemPrompt: string;
  sessionId: string | null;
  // Whether the server accepts the CUSTOM `usage` event; absent from an older server.
  usageEvents?: boolean;
}

// None of these calls does real work on the server, so a request that hangs is a dead
// connection. Without a deadline it would never settle and the runner would stop polling.
const REQUEST_TIMEOUT_MS = 30_000;

// Claiming a chat message is the one call that does wait: the server holds it until a
// message turns up, so the answer starts the moment it is sent. The deadline has to
// outlast that wait, or the runner would abort every idle claim.
const CHAT_CLAIM_TIMEOUT_MS = 35_000;

// The status is carried so the caller can tell a rejected key from a server that is down.
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfterSeconds = 0,
  ) {
    super(message);
  }
}

function retryAfterSeconds(header: string | null): number {
  if (!header) return 0;
  if (/^\d+(?:\.\d+)?$/.test(header)) return Math.ceil(Number(header));
  if (!/^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(header)) return 0;
  return Math.ceil((Date.parse(header) - Date.now()) / 1000);
}

// The api counts requests in one-minute windows. Retrying inside the same window costs
// the last chance to deliver the answer.
export async function waitForKeyLimit(error: unknown): Promise<void> {
  if (!(error instanceof RequestError) || error.status !== 429) return;
  const seconds = error.retryAfterSeconds;
  if (Number.isInteger(seconds) && seconds > 0 && seconds <= 60)
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
}

// A failure to deliver a result must not replace it with a failed command.
export class ResultUploadError extends Error {}

// A 400 is a batch this instance cannot read, such as reasoning sent to an older replica
// while an upgrade rolls out. Another replica may read it.
export function isTransientEventError(error: unknown): boolean {
  if (error instanceof RequestError) {
    return (
      error.status === 400 || error.status === 408 || error.status === 429 || error.status >= 500
    );
  }
  return (
    error instanceof TypeError ||
    (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))
  );
}

export class Client {
  constructor(private readonly config: RunnerConfig) {}

  private async post(
    path: string,
    body?: unknown,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<Response> {
    const res = await fetch(`${this.config.url}${path}`, {
      method: 'POST',
      headers: {
        'x-api-key': this.config.apiKey,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new RequestError(
        res.status,
        `POST ${path} failed with ${res.status}: ${(await res.text()).slice(0, 200)}`,
        retryAfterSeconds(res.headers.get('retry-after')),
      );
    }
    return res;
  }

  private async postResult(path: string, body: unknown): Promise<void> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await this.post(path, body);
        return;
      } catch (error) {
        // An invalid payload still needs a smaller failure report to close the task.
        if (error instanceof RequestError && [400, 413, 422].includes(error.status)) throw error;
        if (attempt === 1 && isTransientEventError(error)) {
          await waitForKeyLimit(error);
          continue;
        }
        throw new ResultUploadError(String(error), { cause: error });
      }
    }
  }

  async claim(): Promise<Run | null> {
    const res = await this.post('/agent-runs/claim');
    const body = (await res.json()) as { run: Run | null };
    return body.run;
  }

  // True when someone stopped the run: the server has no connection to this machine, so
  // the stop is returned on the calls the runner already makes.
  async heartbeat(runId: number, attempt?: number): Promise<boolean> {
    return canceled(
      await this.post(`/agent-runs/${runId}/heartbeat`, attempt == null ? undefined : { attempt }),
    );
  }

  // `usage` is what the last model call of the run read and wrote. Left out where the
  // command reported nothing about it, which stores the run without counts.
  async report(
    runId: number,
    result: {
      status: 'success' | 'failed';
      attempt?: number;
      output?: string;
      error?: string;
      usage?: ContextUsage | null;
      sessionId?: string;
    },
  ): Promise<void> {
    await this.postResult(`/agent-runs/${runId}/result`, result);
  }

  // True when someone stopped the run. `cliSessionId` is the session of a command that is
  // not Codex, which the server keeps on the run so a stopped run can still be resumed.
  async runEvents(
    run: Run,
    offset: number,
    events: AgUiEvent[],
    sessionId?: string,
    cliSessionId?: string,
  ): Promise<boolean> {
    return canceled(
      await this.post(`/agent-runs/${run.id}/events`, {
        attempt: run.attempts,
        offset,
        events,
        ...(sessionId && { sessionId }),
        ...(cliSessionId && { cliSessionId }),
      }),
    );
  }

  async claimChat(): Promise<ChatMessage | null> {
    const res = await this.post('/agent-chats/claim', undefined, CHAT_CLAIM_TIMEOUT_MS);
    const body = (await res.json()) as { message: ChatMessage | null };
    return body.message;
  }

  // `sessionId` binds the thread to that session for every later message in it. `offset`
  // is the place of the first event in the answer, so a batch sent again after a lost
  // response is not stored twice. True when the member stopped the answer: the server has
  // no connection to this machine, so the stop is returned on the calls the runner
  // already makes.
  async chatEvents(
    message: ChatMessage,
    offset: number,
    events: AgUiEvent[],
    sessionId?: string,
  ): Promise<boolean> {
    const res = await this.post(`/agent-chats/${message.id}/events`, {
      attempt: message.attempts,
      offset,
      events,
      ...(sessionId && { sessionId }),
    });
    return canceled(res);
  }

  // True when the member stopped the answer. This is how a command that is writing
  // nothing learns of the stop.
  async chatHeartbeat(message: ChatMessage): Promise<boolean> {
    return canceled(
      await this.post(
        `/agent-chats/${message.id}/heartbeat`,
        message.attempts == null ? undefined : { attempt: message.attempts },
      ),
    );
  }

  // `usage` is the size of the context the answer left behind. Left out where the
  // command reported nothing about it, which keeps the number the thread already has.
  async chatResult(
    message: ChatMessage,
    result: { status: 'success' | 'failed'; error?: string; usage?: ContextUsage | null },
  ): Promise<void> {
    await this.postResult(`/agent-chats/${message.id}/result`, {
      attempt: message.attempts,
      ...result,
    });
  }
}

// An instance too old to know about stopping answers this with 204 and no body, or with no
// `canceled`, which reads the same way as work nobody stopped.
async function canceled(res: Response): Promise<boolean> {
  const body = (await res.json().catch(() => ({}))) as { canceled?: boolean };
  return body.canceled === true;
}
