import { AsyncLocalStorage } from 'node:async_hooks';
import { db, agentChatMessage, agentChatThread, agentRun, aiAgent } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import { executionState } from './run-queue';

// Where a queued run comes from (see "Run initiator" and "Run origin" in docs/dev/agents.md).
// When an agent queues a run, the new run keeps the initiator of the work the agent does,
// so a chain of agents stays the work of the person or the project that started it. The
// initiator is never read from a request.
export interface RunOrigin {
  requestedByUserId: string | null;
  startedByUserId: string | null;
  parentRunId: number | null;
  // Set when the agent's own run is deleted: the new one cannot take its limits from it.
  openOnly?: boolean;
}

// What an agent works on: the initiator and its queued run, null in a chat. A chat names its
// thread, where the agent keeps one, and an internal agent's work the projects it reaches.
export interface AgentWork {
  initiator: string | null;
  runId: number | null;
  threadId?: string | null;
  projectIds?: number[];
  // Called before a tool that changes something runs: its change can stay even when the call fails.
  onWrite?: () => void;
}

const working = new AsyncLocalStorage<AgentWork>();

// Runs a tool call an agent makes as part of `work`: an internal agent's in its run or
// chat, an external agent's over MCP in the run its client names.
export function actFor<T>(work: AgentWork | null, call: () => Promise<T>): Promise<T> {
  return work ? working.run(work, call) : call();
}

export function currentWork(): AgentWork | null {
  return working.getStore() ?? null;
}

// The header an external agent's MCP client sends with the run it works on, the
// ITSAPLAN_RUN_ID the runner sets for the command it starts: a run's id, or `chat-<id>` with
// the id of the chat answer.
const RUN_HEADER = 'x-itsaplan-run-id';
const CHAT_ANSWER = /^chat-(\d+)$/;

// The work of the run or the chat answer an external agent names, when it is the agent's and
// runs now. Any other names no work, so an agent cannot act for the person of a run not its own.
// A run steered from outside the team keeps its limits when it was stopped or deleted: its command
// can work on for a while.
export async function namedRunWork(
  agentUserId: string,
  headers: Headers,
): Promise<AgentWork | null> {
  const named = headers.get(RUN_HEADER);
  const answerId = Number(named?.match(CHAT_ANSWER)?.[1]);
  if (Number.isSafeInteger(answerId)) return chatWork(agentUserId, answerId);
  const runId = Number(named);
  if (!Number.isSafeInteger(runId) || runId <= 0) return null;
  const [run] = await db
    .select({
      initiator: agentRun.requestedByUserId,
      isWork: sql<boolean>`${aiAgent.userId} = ${agentUserId}
        AND (${agentRun.openOnly} OR ${executionState} = 'running')`,
    })
    .from(agentRun)
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    .where(eq(agentRun.id, runId));
  if (!run) return { initiator: null, runId };
  return run.isWork ? { initiator: run.initiator, runId } : null;
}

async function chatWork(agentUserId: string, answerId: number): Promise<AgentWork | null> {
  const [answer] = await db
    .select({ initiator: agentChatThread.userId, threadId: agentChatThread.id })
    .from(agentChatMessage)
    .innerJoin(agentChatThread, eq(agentChatThread.id, agentChatMessage.threadId))
    .innerJoin(aiAgent, eq(aiAgent.id, agentChatMessage.agentId))
    .where(
      and(
        eq(agentChatMessage.id, answerId),
        eq(agentChatMessage.status, 'streaming'),
        eq(aiAgent.userId, agentUserId),
      ),
    );
  return answer ? { ...answer, runId: null } : null;
}

// An agent outside any work, such as one whose calls name no run, queues the project's work.
export async function runOrigin(actorUserId: string | null | undefined): Promise<RunOrigin> {
  if (!actorUserId) return { requestedByUserId: null, startedByUserId: null, parentRunId: null };
  const [agent] = await db
    .select({ id: aiAgent.id })
    .from(aiAgent)
    .where(eq(aiAgent.userId, actorUserId));
  if (!agent) {
    return { requestedByUserId: actorUserId, startedByUserId: actorUserId, parentRunId: null };
  }
  const work = working.getStore();
  const origin = { requestedByUserId: work?.initiator ?? null, startedByUserId: actorUserId };
  if (work?.runId == null) return { ...origin, parentRunId: null };
  const [run] = await db
    .select({ id: agentRun.id })
    .from(agentRun)
    .where(eq(agentRun.id, work.runId));
  return run
    ? { ...origin, parentRunId: run.id }
    : { ...origin, parentRunId: null, openOnly: true };
}
