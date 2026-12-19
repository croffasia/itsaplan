import { describe, it, expect, beforeEach } from 'bun:test';
import { SpanType } from '@mastra/core/observability';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, teamOf } from '#tests/helpers/agents';
import { joinProject } from '#tests/helpers/members';
import { recordSpans } from '#tests/helpers/traces';

// GET /projects/:key/ai-agents/ranking and GET /ai-agents/ranking: the agents in the order a
// new chat offers them. Chat answers are counted by their traces, seeded the way the exporter
// writes them: a root span carrying the member who chatted.

let nextId = 0;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function seedTraces(
  times: number,
  metadata: Record<string, unknown>,
  startedAt = daysAgo(1),
): Promise<void> {
  for (let i = 0; i < times; i++) {
    const id = `ranking-${++nextId}`;
    await recordSpans({
      traceId: id,
      spanId: id,
      name: 'agent run',
      spanType: SpanType.AGENT_RUN,
      startedAt,
      endedAt: startedAt,
      metadata,
    });
  }
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const teamId = await teamOf(asOwner, 'MKT');
  const ids: number[] = [];
  for (const name of ['Alpha', 'Bravo', 'Charlie', 'Delta']) {
    const res = await createAgent(asOwner, 'MKT', {
      name,
      username: name.toLowerCase(),
      kind: 'internal',
    });
    ids.push(res.data!.agent.id);
  }
  const [alpha, bravo, charlie, delta] = ids as [number, number, number, number];
  return { owner, asOwner, teamId, alpha, bravo, charlie, delta };
}

const projectRanking = (api: Api) => api.projects({ projectKey: 'MKT' })['ai-agents'].ranking.get();

describe('agent chat ranking', () => {
  beforeEach(resetDb);

  it("puts the caller's chats first, then others' chats, then the newest agents", async () => {
    const { owner, asOwner, teamId, alpha, bravo, charlie, delta } = await setup();
    const other = await joinProject(asOwner, 'MKT', { name: 'Other' });
    await seedTraces(2, { teamId, agentId: bravo, userId: owner.userId });
    await seedTraces(3, { teamId, agentId: alpha, userId: other.userId });
    await seedTraces(1, { teamId, agentId: charlie, userId: other.userId });
    // Older than the ranked days, and runs, which no member chatted in.
    await seedTraces(5, { teamId, agentId: delta, userId: owner.userId }, daysAgo(40));
    await seedTraces(5, { teamId, agentId: delta, runId: 1 });

    const res = await projectRanking(asOwner);
    expect(res.status).toBe(200);
    expect(res.data!).toEqual([bravo, alpha, charlie, delta]);

    // The other member sees their own chats first.
    expect((await projectRanking(other.api)).data!).toEqual([alpha, charlie, bravo, delta]);
  });

  it('orders agents nobody chatted with newest first', async () => {
    const { asOwner, alpha, bravo, charlie, delta } = await setup();

    expect((await projectRanking(asOwner)).data!).toEqual([delta, charlie, bravo, alpha]);
  });

  it('denies a non-member the project ranking with 403', async () => {
    await setup();
    const outsider = await signUpTestUser({ name: 'Outsider' });

    expect((await projectRanking(authedApi(outsider.cookie))).status).toBe(403);
  });

  it('ranks the agents of every project the caller may chat in from the home page', async () => {
    const { owner, asOwner, teamId, alpha, bravo, charlie, delta } = await setup();
    await seedTraces(1, { teamId, agentId: charlie, userId: owner.userId });

    const res = await asOwner['ai-agents'].ranking.get();
    expect(res.status).toBe(200);
    expect(res.data!).toEqual([charlie, delta, bravo, alpha]);

    const outsider = await signUpTestUser({ name: 'Outsider' });
    expect((await authedApi(outsider.cookie)['ai-agents'].ranking.get()).data!).toEqual([]);
  });
});
