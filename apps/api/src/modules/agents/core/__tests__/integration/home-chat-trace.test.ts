import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { agentTrace, agentTraceSpan, db } from '@repo/db';
import { and, eq } from 'drizzle-orm';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent, projectIdOf } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { streamAgent } from '../../runtime';
import { getMastra } from '../../runtime/observability';

// A chat across several projects names on its trace the projects its tool calls worked in,
// which its cost is split between. An OpenAI-compatible model asks for get_project in the
// project `asked` names, then answers.
let asked = '';
let calls = 0;

function reply(): Response {
  calls++;
  const toolCall = {
    id: `call_${calls}`,
    type: 'function',
    function: { name: 'get_project', arguments: JSON.stringify({ projectKey: asked }) },
  };
  const answers = calls > 1;
  const chunk = (choice: object, extra: object = {}) =>
    `data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'm', choices: [{ index: 0, ...choice }], ...extra })}\n\n`;
  let body = chunk({ delta: { role: 'assistant', content: answers ? 'Done.' : '' } });
  if (!answers) body += chunk({ delta: { tool_calls: [{ index: 0, ...toolCall }] } });
  body += chunk(
    { delta: {}, finish_reason: answers ? 'stop' : 'tool_calls' },
    { usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } },
  );
  return new Response(`${body}data: [DONE]\n\n`, {
    headers: { 'content-type': 'text/event-stream' },
  });
}

describe('home chat trace', () => {
  let endpoint: ReturnType<typeof Bun.serve>;

  beforeEach(async () => {
    await resetDb();
    calls = 0;
    endpoint = Bun.serve({ port: 0, fetch: () => reply() });
  });

  afterEach(async () => {
    await endpoint.stop(true);
  });

  async function setup() {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const mkt = await projectIdOf(asOwner, 'MKT');
    const ops = await projectIdOf(asOwner, 'OPS');
    const credentialId = await createCredential(asOwner, 'MKT', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${endpoint.port}/v1` },
    });
    const agent = (
      await createAgent(asOwner, 'MKT', {
        name: 'Scout',
        username: 'scout',
        kind: 'internal',
        projectIds: [mkt, ops],
        modelCredentialId: credentialId,
        model: 'any-model',
      })
    ).data!.agent;
    return { owner, agent, mkt, ops };
  }

  async function chat(agentId: number, projectIds: number[], userId: string) {
    for await (const event of streamAgent(agentId, projectIds, 'hi', { callerUserId: userId })) {
      if (event.type === 'error') throw new Error(event.message);
    }
    await getMastra().observability.flush();
    const [trace] = await db.select().from(agentTrace).where(eq(agentTrace.agentId, agentId));
    return trace!;
  }

  it('names the projects it worked in, and none it only could', async () => {
    const { owner, agent, mkt, ops } = await setup();
    asked = agent.projects.find((one) => one.id === ops)!.ref;

    const trace = await chat(agent.id, [mkt, ops], owner.userId);
    expect(calls).toBe(2);
    expect(trace).toMatchObject({ projectId: null, projectIds: [ops], userId: owner.userId });
  });

  it('records each model call with its model and tokens', async () => {
    const { owner, agent, mkt } = await setup();
    asked = agent.projects.find((one) => one.id === mkt)!.ref;

    const trace = await chat(agent.id, [mkt], owner.userId);
    const modelCalls = await db
      .select()
      .from(agentTraceSpan)
      .where(and(eq(agentTraceSpan.traceId, trace.id), eq(agentTraceSpan.type, 'model_inference')));
    expect(modelCalls).toHaveLength(2);
    for (const call of modelCalls) {
      expect(call).toMatchObject({ model: 'any-model', inputTokens: 1, outputTokens: 1 });
      expect(call.provider).toBeTruthy();
    }
  });

  // The steps view shows an internal agent's text from these spans, as it does an external one's.
  it('records the text the model wrote as a text chunk', async () => {
    const { owner, agent, mkt } = await setup();
    asked = agent.projects.find((one) => one.id === mkt)!.ref;

    const trace = await chat(agent.id, [mkt], owner.userId);
    const chunks = await db
      .select()
      .from(agentTraceSpan)
      .where(and(eq(agentTraceSpan.traceId, trace.id), eq(agentTraceSpan.type, 'model_chunk')));
    const texts = chunks.filter(
      (chunk) => (chunk.attributes as { chunkType?: string }).chunkType === 'text',
    );
    expect(texts.map((chunk) => chunk.output)).toContainEqual({ text: 'Done.' });
  });

  it('keeps the one project of a chat inside a project', async () => {
    const { owner, agent, mkt } = await setup();
    asked = agent.projects.find((one) => one.id === mkt)!.ref;

    const trace = await chat(agent.id, [mkt], owner.userId);
    expect(trace).toMatchObject({ projectId: mkt, projectIds: [mkt], userId: owner.userId });
  });
});
