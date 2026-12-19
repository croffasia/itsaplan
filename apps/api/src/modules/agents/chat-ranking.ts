import { agentTrace, db } from '@repo/db';
import { and, gte, inArray, isNotNull, sql } from 'drizzle-orm';

// The default trace retention, so the ranking reads the same days on every instance.
const RANKED_DAYS = 30;

// The agents in the order a new chat offers them: the ones the caller chatted with most, then
// the ones others chatted with most, then the newest. Each chat answer leaves a trace with its
// member, which counts the chats of agents that keep no history too.
export async function rankChatAgents(userId: string, agents: { id: number }[]): Promise<number[]> {
  if (agents.length === 0) return [];
  const agentIds = agents.map((agent) => agent.id);
  const rows = await db
    .select({
      agentId: agentTrace.agentId,
      own: sql<number>`count(*) FILTER (WHERE ${agentTrace.userId} = ${userId})`.mapWith(Number),
      others: sql<number>`count(*) FILTER (WHERE ${agentTrace.userId} <> ${userId})`.mapWith(
        Number,
      ),
    })
    .from(agentTrace)
    .where(
      and(
        inArray(agentTrace.agentId, agentIds),
        isNotNull(agentTrace.userId),
        gte(agentTrace.startedAt, sql`now() - make_interval(days => ${RANKED_DAYS})`),
      ),
    )
    .groupBy(agentTrace.agentId);
  const chats = new Map(rows.map((row) => [row.agentId, row]));
  const own = (id: number) => chats.get(id)?.own ?? 0;
  const others = (id: number) => chats.get(id)?.others ?? 0;
  return agentIds.sort((a, b) => own(b) - own(a) || others(b) - others(a) || b - a);
}
