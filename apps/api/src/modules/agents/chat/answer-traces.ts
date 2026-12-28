import { agentChatEvent, agentChatMessage, agentChatThread, aiAgent, db } from '@repo/db';
import { and, asc, eq, inArray, or, type SQL } from 'drizzle-orm';
import { writeSpans, writeTraces } from '../core/runtime/trace-exporter';
import {
  NO_RESULT,
  countsExternalWork,
  eventTimes,
  rootName,
  traceIdOf,
  traceSpans,
  type TraceRoot,
} from '../runner/external-trace';
import type { AgUiEventBody } from '../model';

// The traces of external agents' chat answers. Account deletion uses this file, so it keeps
// to few imports: the chat service reaches most of the api.

// The statuses an answer can still be worked on in: a runner claims either, and only
// these take events, heartbeats and a result.
export const LIVE_STATUSES = ['pending', 'streaming'];

// Before an account is deleted: the answers in its chats and, for an agent's account, the
// answers it writes.
export function stopAnswersOfAccount(userId: string): Promise<void> {
  return stopLiveAnswers(
    or(
      inArray(
        agentChatMessage.threadId,
        db
          .select({ id: agentChatThread.id })
          .from(agentChatThread)
          .where(eq(agentChatThread.userId, userId)),
      ),
      inArray(
        agentChatMessage.agentId,
        db.select({ id: aiAgent.id }).from(aiAgent).where(eq(aiAgent.userId, userId)),
      ),
    ),
  );
}

// A delete takes the answers and their events with it. An answer still being written is
// stopped and its trace written first, so its model calls stay in AI usage.
export async function stopLiveAnswers(where: SQL | undefined): Promise<void> {
  const stopped = await db
    .update(agentChatMessage)
    .set({ status: 'canceled', finishedAt: new Date() })
    .where(and(where, inArray(agentChatMessage.status, LIVE_STATUSES)))
    .returning({ id: agentChatMessage.id });
  await writeChatTraces(stopped.map((row) => row.id));
}

// Writes the trace of each ended answer's last attempt from the events its runner reported,
// once, counted as the instance setting stands when it ends. A failed write is logged: the
// answer itself is already recorded.
export async function writeChatTraces(messageIds: number[]): Promise<void> {
  if (messageIds.length === 0) return;
  try {
    for (const answer of await selectAnswers(messageIds)) {
      const events = await db
        .select({ payload: agentChatEvent.payload, createdAt: agentChatEvent.createdAt })
        .from(agentChatEvent)
        .where(eq(agentChatEvent.messageId, answer.id))
        .orderBy(asc(agentChatEvent.id));
      await writeAttemptTrace(answer, answer.attempts, events, {
        at: answer.finishedAt ?? undefined,
        error: answerError(answer),
      });
    }
  } catch (error) {
    console.error('[agent-chat] could not write the trace of an answer:', error);
  }
}

// An answer claimed again was abandoned by the runner that held it. The events the claim
// cleared become that attempt's trace, ending with its last event.
export async function closeAbandonedAttempt(
  messageId: number,
  attempt: number,
  events: (AnswerEvent & { id: number })[],
): Promise<void> {
  if (attempt < 1) return;
  try {
    const [answer] = await selectAnswers([messageId]);
    events.sort((a, b) => a.id - b.id);
    if (answer) await writeAttemptTrace(answer, attempt, events, { error: NO_RESULT });
  } catch (error) {
    console.error('[agent-chat] could not write the trace of an abandoned answer:', error);
  }
}

function selectAnswers(messageIds: number[]) {
  return db
    .select({
      id: agentChatMessage.id,
      agentId: agentChatMessage.agentId,
      attempts: agentChatMessage.attempts,
      status: agentChatMessage.status,
      lastError: agentChatMessage.lastError,
      finishedAt: agentChatMessage.finishedAt,
      userId: agentChatThread.userId,
      teamId: aiAgent.teamId,
      username: aiAgent.username,
    })
    .from(agentChatMessage)
    .innerJoin(agentChatThread, eq(agentChatThread.id, agentChatMessage.threadId))
    .innerJoin(aiAgent, eq(aiAgent.id, agentChatMessage.agentId))
    .where(inArray(agentChatMessage.id, messageIds));
}

type AnswerEvent = { payload: unknown; createdAt: Date };

// One trace per attempt of an answer, from that attempt's events in the order they came.
async function writeAttemptTrace(
  answer: Awaited<ReturnType<typeof selectAnswers>>[number],
  attempt: number,
  rows: AnswerEvent[],
  close: NonNullable<TraceRoot['close']>,
): Promise<void> {
  if (rows.length === 0) return;
  const traceId = traceIdOf(`chat:${answer.id}:${attempt}`);
  const events = rows.map((row) => ({
    event: row.payload as AgUiEventBody,
    receivedAt: row.createdAt.toISOString(),
  }));
  await writeTraces([
    {
      id: traceId,
      teamId: answer.teamId,
      agentId: answer.agentId,
      projectId: null,
      projectIds: [],
      userId: answer.userId,
      counted: await countsExternalWork(),
      startedAt: eventTimes(events)[0]!,
    },
  ]);
  const spans = traceSpans(events, { traceId, name: rootName(answer.username), close });
  await writeSpans(spans.map((span) => span.row));
}

// A stopped answer ends without an error, as a stopped run does.
function answerError(answer: { status: string; lastError: string | null }): string | null {
  if (answer.status === 'failed') return answer.lastError ?? 'Answer failed';
  return null;
}
