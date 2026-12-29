import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Agent, type AgentConfig } from '@mastra/core/agent';
import { createTool } from '@mastra/core/tools';
import { UrlNotAllowedError } from '@repo/net';
import { z } from 'zod';
import { createAgent } from '#tests/helpers/agents';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { processAgentRuns } from '../../../core/run-poller';
import { getMastra } from '../../../core/runtime/observability';
import {
  modelAt,
  modelCalledWith,
  modelIdleTimeout,
  publicModelFetch,
  setPublicModelsOnly,
} from '../../model-address';

const REFUSAL = "The model's address must be on the public internet";
const PRIVATE = ['http://127.0.0.1:1234/v1', 'https://localhost/v1', 'http://169.254.169.254/v1'];
// An address literal, so nothing is resolved and nothing is sent.
const PUBLIC = 'http://93.184.216.34/v1';

// A model on this machine. It asks for the tool on the first call of a conversation, answers
// "ok" on the next, and keeps what each request carried.
function localModel() {
  const requests: { path: string; headers: Record<string, string>; body: unknown }[] = [];
  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      const body = (await req.json()) as { stream?: boolean; messages: { role: string }[] };
      const { host: _host, connection: _connection, ...headers } = Object.fromEntries(req.headers);
      requests.push({ path: new URL(req.url).pathname, headers, body });
      const answered = body.messages.some((message) => message.role === 'tool');
      const call = {
        index: 0,
        id: 'call-1',
        type: 'function',
        function: { name: 'ping', arguments: '{}' },
      };
      const message = answered ? { content: 'ok' } : { tool_calls: [call] };
      const finish_reason = answered ? 'stop' : 'tool_calls';
      const base = { id: 'c1', created: 0, model: 'm' };
      const usage = { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 };
      if (!body.stream) {
        const choices = [{ index: 0, finish_reason, message: { role: 'assistant', ...message } }];
        return Response.json({ ...base, object: 'chat.completion', choices, usage });
      }
      const chunks = [
        { choices: [{ index: 0, delta: { role: 'assistant', ...message } }] },
        { choices: [{ index: 0, delta: {}, finish_reason }], usage },
      ].map((chunk) => ({ ...base, object: 'chat.completion.chunk', ...chunk }));
      const events = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join('');
      return new Response(`${events}data: [DONE]\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      });
    },
  });
  return { url: `http://127.0.0.1:${server.port}/v1`, requests, stop: () => server.stop(true) };
}

describe('model address', () => {
  let model: ReturnType<typeof localModel>;

  beforeEach(async () => {
    await resetDb();
    model = localModel();
  });

  afterEach(async () => {
    setPublicModelsOnly(false);
    await model.stop();
  });

  async function setup() {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner = authedApi(owner.cookie);
    const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
    const credentials = asOwner.teams({ teamId: project.data!.teamId }).integrations;
    const save = (baseUrl: string) =>
      credentials.post({
        integrationKey: 'openai-compatible',
        credential: { apiKey: 'sk-test', baseUrl },
      });
    return { asOwner, credentials, save };
  }

  it('takes a local model unless a build asks for public ones', async () => {
    const { credentials, save } = await setup();
    expect((await save(PRIVATE[0]!)).status).toBe(201);

    setPublicModelsOnly(true);
    for (const url of PRIVATE) {
      const refused = await save(url);
      expect(refused.status).toBe(400);
      expect(refused.error?.value).toMatchObject({ error: REFUSAL });
    }
    expect((await save(PUBLIC)).status).toBe(201);
    expect((await credentials.get({ query: {} })).data!.total).toBe(2);
  });

  it('refuses a provider whose own address is local', async () => {
    const { credentials } = await setup();
    const save = (integrationKey: string) =>
      credentials.post({ integrationKey, credential: { apiKey: 'sk-test' } });
    expect((await save('lmstudio')).status).toBe(201);

    setPublicModelsOnly(true);
    const refused = await save('lmstudio');
    expect(refused.status).toBe(400);
    expect(refused.error?.value).toMatchObject({ error: REFUSAL });
    expect((await save('openai')).status).toBe(201);
  });

  it('refuses a change of a credential that keeps a local address, and allows its new name', async () => {
    const { credentials, save } = await setup();
    const { id } = (await save(model.url)).data!;
    const credential = credentials({ credentialId: id });
    setPublicModelsOnly(true);

    expect((await credential.patch({ label: 'Office' })).status).toBe(200);
    expect((await credential.patch({ credential: { apiKey: 'sk-new' } })).status).toBe(400);
    const moved = { apiKey: 'sk-new', baseUrl: PUBLIC };
    expect((await credential.patch({ credential: moved })).status).toBe(200);
  });

  it('runs an agent on a local model only while the build allows one', async () => {
    const { asOwner, save } = await setup();
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Bot',
      username: 'bot',
      kind: 'internal',
      modelCredentialId: (await save(model.url)).data!.id,
      model: 'm',
    });
    const run = async () => {
      const queued = await asOwner
        .projects({ projectKey: 'MKT' })
        ['ai-agents']({ agentId: created.data!.agent.id })
        .run.post({ prompt: 'hi' });
      await processAgentRuns();
      return (await asOwner['agent-runs']({ runId: queued.data!.runId }).get()).data;
    };

    expect(await run()).toMatchObject({ status: 'success' });
    const sent = model.requests.length;
    expect(sent).toBeGreaterThan(0);

    setPublicModelsOnly(true);
    expect(await run()).toMatchObject({ output: null, error: REFUSAL });
    expect(model.requests).toHaveLength(sent);
    await getMastra().observability.flush();
  });

  it('allows a silent model to wait longer than five minutes only for an extended wait', () => {
    expect(modelIdleTimeout(30_000)).toBe(300_000);
    expect(modelIdleTimeout(300_000)).toBeGreaterThan(300_000);
    expect(modelIdleTimeout(3_600_000)).toBeGreaterThan(3_600_000);
  });

  it('checks the address of each request, whatever was checked before', async () => {
    await expect(publicModelFetch(model.url, { method: 'POST', body: '{}' })).rejects.toThrow(
      UrlNotAllowedError,
    );
    expect(model.requests).toHaveLength(0);
  });

  it('sends what the runtime itself would send, and keeps the provider name', async () => {
    const address = {
      providerId: 'openai-compatible',
      modelId: 'm',
      apiKey: 'sk-test',
      url: model.url,
    };
    const talk = async (config: AgentConfig['model']) => {
      model.requests.length = 0;
      const agent = new Agent({
        id: 'a',
        name: 'A',
        instructions: 'Help.',
        model: config,
        tools: {
          ping: createTool({
            id: 'ping',
            description: 'Answers pong.',
            inputSchema: z.object({ note: z.string().optional() }),
            execute: async () => 'pong',
          }),
        },
      });
      const options = { providerOptions: { openaiCompatible: { reasoningEffort: 'low' } } };
      const generated = await agent.generate('hi', options);
      const streamed = await agent.stream('hi', options);
      return {
        texts: [generated.text, await streamed.text],
        usage: [generated.usage.inputTokens, (await streamed.usage).inputTokens],
        provider: (await agent.getModel()).provider,
        requests: model.requests.map(({ headers, ...request }) => ({
          ...request,
          authorization: headers.authorization,
          contentType: headers['content-type'],
        })),
      };
    };

    const own = await talk(modelAt(address));
    expect(own.texts).toEqual(['ok', 'ok']);
    expect(own.requests).toHaveLength(4);
    expect(await talk(modelCalledWith((url, init) => fetch(url, init), address))).toEqual(own);
  });
});
