import { db, agentRun, aiAgent } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';

// The conversations of agent runs. A run goes on in one: queued with `enqueueAgentRun`'s
// `conversation`, or by default in the thread of its issue, document or schedule, or one of
// its own (`runThreadId`), which an internal agent recalls while its memory is on. A run that
// `continues` its conversation recalls it whatever the agent's memory: an internal agent reads
// the thread, an external one resumes the session its runner reported for an earlier run of it.
export interface Conversation {
  id: string;
  continues: boolean;
}

// Whether the agent's next run in the conversation finds its earlier turns there: an internal
// agent's run in it succeeded, or an external agent's runner reported a session for one.
export async function conversationHolds(conversationId: string, agentId: number): Promise<boolean> {
  const [held] = await db
    .select({ id: agentRun.id })
    .from(agentRun)
    .innerJoin(aiAgent, eq(aiAgent.id, agentRun.agentId))
    .where(
      and(
        eq(agentRun.threadId, conversationId),
        eq(agentRun.agentId, agentId),
        sql`CASE WHEN ${aiAgent.kind} = 'internal' THEN ${agentRun.status} = 'success'
          ELSE ${agentRun.sessionId} IS NOT NULL END`,
      ),
    )
    .limit(1);
  return held !== undefined;
}

// Deletes what the internal agents recall of the conversations. An external agent's sessions
// stay with its runner.
export { deleteThreads as deleteConversations } from './runtime/memory';
