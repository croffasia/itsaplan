import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { inspect } from 'node:util';
import { api, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { createRole } from '#tests/helpers/roles';
import { db } from '@repo/db';
import { sql } from 'drizzle-orm';
import { getKnowledgeMastra } from '../../runtime/observability';

let calls: { messages: { role: string; content: unknown }[]; tools?: unknown[] }[] = [];
let output = '';
let rateLimited = false;
let duringModel: (() => Promise<void>) | undefined;
let endpoint: ReturnType<typeof Bun.serve>;

beforeEach(async () => {
  await resetDb();
  calls = [];
  output = '';
  rateLimited = false;
  duringModel = undefined;
  endpoint = Bun.serve({
    port: 0,
    async fetch(request) {
      calls.push((await request.json()) as (typeof calls)[number]);
      await duringModel?.();
      if (rateLimited)
        return Response.json(
          { error: { message: 'Rate limited' } },
          {
            status: 429,
            headers: { 'Retry-After': '1' },
          },
        );
      return Response.json({
        id: 'test',
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: output } },
        ],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      });
    },
  });
});

afterEach(async () => {
  await getKnowledgeMastra().observability.flush();
  await endpoint.stop(true);
});

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const client = authedApi(owner.cookie);
  await createProject(client, { key: 'MKT', name: 'Marketing' });
  const credentialId = await createCredential(client, 'MKT', {
    integrationKey: 'openai-compatible',
    credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${endpoint.port}/v1` },
  });
  const agent = (
    await createAgent(client, 'MKT', {
      name: 'Bot',
      username: 'bot',
      kind: 'internal',
      modelCredentialId: credentialId,
      model: 'test',
      instructions: 'SECRET AGENT INSTRUCTIONS',
      memoryEnabled: true,
      tools: ['update_issue'],
    })
  ).data!.agent;
  return { client, agent, credentialId };
}

describe('restricted knowledge answer', () => {
  it('lists only eligible agents in the selected project without calling the model', async () => {
    const { client, agent, credentialId } = await setup();
    await createAgent(client, 'MKT', { name: 'External', username: 'external', kind: 'external' });
    await createAgent(client, 'MKT', {
      name: 'Disabled',
      username: 'disabled',
      kind: 'internal',
      chatEnabled: false,
      modelCredentialId: credentialId,
      model: 'test',
    });
    await createAgent(client, 'MKT', {
      name: 'Missing model',
      username: 'missing',
      kind: 'internal',
    });
    await createProject(client, { key: 'OTH', name: 'Other' });
    const otherCredentialId = await createCredential(client, 'OTH', {
      integrationKey: 'openai-compatible',
      credential: { apiKey: 'sk-other', baseUrl: `http://localhost:${endpoint.port}/v1` },
    });
    await createAgent(client, 'OTH', {
      modelCredentialId: otherCredentialId,
      model: 'test',
      name: 'Other project',
      username: 'other',
      kind: 'internal',
    });
    const result = await client.projects({ projectKey: 'MKT' })['knowledge-agents'].get();
    expect(result.status).toBe(200);
    expect(result.data).toEqual({ items: [{ id: agent.id, name: 'Bot' }] });
    expect(calls).toHaveLength(0);
    expect((await api.projects({ projectKey: 'MKT' })['knowledge-agents'].get()).status).toBe(401);
  }, 20_000);

  it('uses only public project Docs, no agent tools, instructions or memory', async () => {
    const { client, agent } = await setup();
    const docs = client.projects({ projectKey: 'MKT' }).documents;
    const source = (
      await docs.post({
        title: 'Export transactions',
        content: 'Export transactions from Reports.',
      })
    ).data!;
    const privatePage = (
      await docs.post({
        title: 'Export private',
        content: 'Export PRIVATE SECRET.',
        isPrivate: true,
      })
    ).data!;
    await docs.post({
      title: 'Export private child',
      content: 'Export CHILD SECRET.',
      parentId: privatePage.id,
    });
    const archived = (
      await docs.post({ title: 'Export archived', content: 'Export ARCHIVED SECRET.' })
    ).data!;
    await client.documents({ documentId: archived.id }).archive.post({ version: archived.version });
    await createProject(client, { key: 'OTH', name: 'Other' });
    await client
      .projects({ projectKey: 'OTH' })
      .documents.post({ title: 'Export other', content: 'Export OTHER SECRET.' });
    output = JSON.stringify({
      documentId: source.id,
      excerpt: 'Export transactions from Reports.',
    });

    const result = await client
      .projects({ projectKey: 'MKT' })
      ['ai-agents']({ agentId: agent.id })
      ['knowledge-answer'].post({ question: 'How to export transactions?' });

    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({
      status: 'answer',
      answer: 'Export transactions from Reports.',
      sources: [{ documentId: source.id, title: 'Export transactions' }],
    });
    expect(result.data?.sources[0]?.path).toEndWith(`/docs/${source.id}`);
    expect(calls).toHaveLength(1);
    const payload = JSON.stringify(calls[0]);
    expect(payload).not.toContain('PRIVATE SECRET');
    expect(payload).not.toContain('CHILD SECRET');
    expect(payload).not.toContain('ARCHIVED SECRET');
    expect(payload).not.toContain('OTHER SECRET');
    expect(payload).not.toContain('SECRET AGENT INSTRUCTIONS');
    expect(calls[0]?.tools ?? []).toHaveLength(0);
    await getKnowledgeMastra().observability.flush();
    const spans = await db.execute(sql`select * from mastra_ai_spans`);
    expect(spans.length).toBeGreaterThan(0);
    expect(JSON.stringify(spans)).toContain('model_inference');
    expect(JSON.stringify(spans)).toContain('inputTokens');
    expect(JSON.stringify(spans)).not.toContain('Export transactions from Reports.');
    expect(JSON.stringify(spans)).not.toContain('How to export transactions?');
  }, 20_000);

  it('rejects an external agent and discards a source changed while answering', async () => {
    const { client, agent } = await setup();
    const external = (
      await createAgent(client, 'MKT', {
        name: 'External',
        username: 'external',
        kind: 'external',
      })
    ).data!.agent;
    const source = (
      await client.projects({ projectKey: 'MKT' }).documents.post({
        title: 'Export',
        content: 'Export the CSV.',
      })
    ).data!;
    const endpointFor = (agentId: number) =>
      client.projects({ projectKey: 'MKT' })['ai-agents']({ agentId })['knowledge-answer'];
    expect((await endpointFor(external.id).post({ question: 'export' })).status).toBe(400);
    output = JSON.stringify({ documentId: source.id, excerpt: 'Export the CSV.' });
    duringModel = async () => {
      await client
        .documents({ documentId: source.id })
        .access.post({ version: source.version, isPrivate: true });
    };
    expect((await endpointFor(agent.id).post({ question: 'export' })).status).toBe(409);
  }, 20_000);

  it('does not permit a project member without Docs read to ask', async () => {
    const { client, agent } = await setup();
    const role = (
      await createRole(client, 'MKT', {
        name: 'No Docs',
        permissions: { ai_agents: { read: true } },
      })
    ).data!;
    const member = await signUpTestUser();
    const invite = (
      await client
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: member.email, role: 'member' })
    ).data!;
    const memberApi = authedApi(member.cookie);
    await memberApi.invites({ token: invite.token }).accept.post();
    await client
      .projects({ projectKey: 'MKT' })
      .members({ userId: member.userId })
      .patch({ role: 'member', roleId: role.id });
    expect(
      (
        await memberApi
          .projects({ projectKey: 'MKT' })
          ['ai-agents']({ agentId: agent.id })
          ['knowledge-answer'].post({ question: 'export' })
      ).status,
    ).toBe(403);
    expect((await memberApi.projects({ projectKey: 'MKT' })['knowledge-agents'].get()).status).toBe(
      403,
    );
    expect(calls).toHaveLength(0);
  }, 20_000);

  it('bounds public retrieval without private pages consuming the limit', async () => {
    const { client, agent } = await setup();
    const docs = client.projects({ projectKey: 'MKT' }).documents;
    for (let i = 0; i < 11; i++) {
      await docs.post({
        title: `Export private ${i}`,
        content: 'Private export.',
        isPrivate: true,
      });
    }
    const source = (await docs.post({ title: 'Export guide', content: 'Export the CSV.' })).data!;
    output = JSON.stringify({ documentId: source.id, excerpt: 'Export the CSV.' });
    const ask = client.projects({ projectKey: 'MKT' })['ai-agents']({ agentId: agent.id })[
      'knowledge-answer'
    ];
    expect((await ask.post({ question: 'export' })).status).toBe(200);
    for (let i = 0; i < 10; i++) {
      await docs.post({ title: `Export public ${i}`, content: 'Export more data.' });
    }
    expect((await ask.post({ question: 'export' })).status).toBe(503);
    expect(calls).toHaveLength(1);
  }, 20_000);

  it('does not retry a rate-limited model request and returns its retry delay', async () => {
    const { client, agent } = await setup();
    await client
      .projects({ projectKey: 'MKT' })
      .documents.post({ title: 'Export', content: 'Export the CSV.' });
    rateLimited = true;
    const logged: string[] = [];
    const errors = spyOn(console, 'error').mockImplementation((...args) => {
      logged.push(inspect(args, { depth: 20 }));
    });
    const result = await client
      .projects({ projectKey: 'MKT' })
      ['ai-agents']({ agentId: agent.id })
      ['knowledge-answer'].post({ question: 'export' });
    expect(calls).toHaveLength(1);
    expect(result.status).toBe(429);
    expect(result.response.headers.get('retry-after')).toBe('1');
    await getKnowledgeMastra().observability.flush();
    errors.mockRestore();
    expect(logged.join(' ')).not.toContain('Export the CSV.');
    expect(logged.join(' ')).not.toContain('export');
  }, 20_000);

  it('rejects fabricated evidence and returns no answer when no source matches', async () => {
    const { client, agent } = await setup();
    const source = (
      await client.projects({ projectKey: 'MKT' }).documents.post({
        title: 'Export',
        content: 'Export the CSV.',
      })
    ).data!;
    const ask = client.projects({ projectKey: 'MKT' })['ai-agents']({ agentId: agent.id })[
      'knowledge-answer'
    ];
    output = JSON.stringify({ documentId: source.id, excerpt: 'Invented export steps.' });
    expect((await ask.post({ question: 'export' })).status).toBe(422);
    expect((await ask.post({ question: 'unfindabletopic' })).data).toEqual({
      status: 'no_answer',
      answer: null,
      sources: [],
    });
    expect(calls).toHaveLength(1);
    expect(
      (
        await api
          .projects({ projectKey: 'MKT' })
          ['ai-agents']({ agentId: agent.id })
          ['knowledge-answer'].post({ question: 'export' })
      ).status,
    ).toBe(401);
  }, 20_000);
});
