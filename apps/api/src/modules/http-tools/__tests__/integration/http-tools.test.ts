import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setExtraIntegrations } from '@repo/agent-tools';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { createAgent } from '#tests/helpers/agents';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createCredential } from '#tests/helpers/integrations';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { setToolSource } from '#modules/agents/tools/extension';
import { agentToolSet } from '#modules/agents/tools/service';
import { httpServiceIntegration } from '../../request';
import { httpToolSource } from '../../service';

const httpTools = (client: Api, teamId: number) => client.teams({ teamId })['http-tools'];

const body = (credentialId: number) => ({
  credentialId,
  name: 'get_post',
  label: 'Get a post',
  description: 'Reads one post of the blog.',
  method: 'GET' as const,
  path: '/posts/{id}',
  params: [
    { name: 'id', in: 'path' as const, type: 'string' as const, required: true, description: '' },
  ],
});

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const credentialId = await createCredential(asOwner, 'MKT', {
    integrationKey: 'http_service',
    label: 'Blog API',
    credential: { baseUrl: 'https://blog.example.com/api', apiKey: 'secret' },
  });
  return { asOwner, teamId: project.data!.teamId, credentialId };
}

describe('HTTP tools', () => {
  beforeEach(async () => {
    await resetDb();
    process.env.EDITION = 'pro';
    setExtraIntegrations([httpServiceIntegration()]);
    setToolSource(httpToolSource);
  });
  afterEach(() => {
    delete process.env.EDITION;
    setExtraIntegrations();
    setToolSource();
  });

  it('is not found without the edition', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    delete process.env.EDITION;
    expect((await httpTools(asOwner, teamId).post(body(credentialId))).status).toBe(404);
  });

  it('creates a tool listed with the configured tools on its credential', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const res = await httpTools(asOwner, teamId).post(body(credentialId));
    expect(res.status).toBe(201);
    expect(res.data).toMatchObject({ name: 'get_post', credentialId, credentialLabel: 'Blog API' });

    const list = await asOwner.teams({ teamId })['agent-tools'].get({ query: { search: 'post' } });
    expect(list.data?.items).toEqual([
      expect.objectContaining({
        id: res.data!.agentToolId,
        toolKey: `http:${res.data!.id}`,
        label: 'Get a post',
        source: 'http',
        supported: true,
        credentialId,
      }),
    ]);
  });

  it('gives an agent the tool with the parameters as its input', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const tool = (await httpTools(asOwner, teamId).post(body(credentialId))).data!;
    const agent = (
      await createAgent(asOwner, 'MKT', { name: 'Bot', username: 'bot', kind: 'external' })
    ).data!.agent;
    await asOwner
      .teams({ teamId })
      ['ai-agents']({ agentId: agent.id })
      ['tool-configs'].put({
        agentToolIds: [tool.agentToolId],
      });

    const set = await agentToolSet(agent);
    expect(set.map((one) => one.name)).toEqual(['get_post']);
    expect(set[0]!.inputSchema.safeParse({ id: '7' }).success).toBe(true);
    expect(set[0]!.inputSchema.safeParse({}).success).toBe(false);
  });

  it('changes the request, and refuses a path parameter missing from the path', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const tool = (await httpTools(asOwner, teamId).post(body(credentialId))).data!;
    const one = httpTools(asOwner, teamId)({ agentToolId: tool.agentToolId });

    await one.patch({ method: 'POST' });
    const changed = await one.patch({ path: '/articles/{id}' });
    expect(changed.data).toMatchObject({ path: '/articles/{id}', method: 'POST' });
    expect((await one.get()).data).toMatchObject({ path: '/articles/{id}' });

    const refused = await one.patch({ path: '/articles' });
    expect(refused.status).toBe(400);
  });

  it('refuses a credential that is not an HTTP service, and a name used twice', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const other = await createCredential(asOwner, 'MKT', {
      integrationKey: 'jina',
      credential: { apiKey: 'jina-key' },
    });
    expect((await httpTools(asOwner, teamId).post(body(other))).status).toBe(400);

    await httpTools(asOwner, teamId).post(body(credentialId));
    expect((await httpTools(asOwner, teamId).post(body(credentialId))).status).toBe(409);
  });

  it('refuses a body parameter on a GET, and a path name not listed', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const withBody = {
      ...body(credentialId),
      params: [
        ...body(credentialId).params,
        {
          name: 'x',
          in: 'body' as const,
          type: 'string' as const,
          required: false,
          description: '',
        },
      ],
    };
    expect((await httpTools(asOwner, teamId).post(withBody)).status).toBe(400);
    const unlisted = { ...body(credentialId), path: '/posts/{id}/{slug}' };
    expect((await httpTools(asOwner, teamId).post(unlisted)).status).toBe(400);
  });

  it('refuses a path that leaves the base URL through a dot segment', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    for (const path of ['/../admin/{id}', '/posts/./{id}', '/%2E%2E/{id}', '/a\\b/{id}']) {
      expect((await httpTools(asOwner, teamId).post({ ...body(credentialId), path })).status).toBe(
        400,
      );
    }
    const plain = { ...body(credentialId), path: '/posts.json/{id}' };
    expect((await httpTools(asOwner, teamId).post(plain)).status).toBe(201);
  });

  it('is deleted with its configured tool', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const tool = (await httpTools(asOwner, teamId).post(body(credentialId))).data!;
    await asOwner.teams({ teamId })['agent-tools']({ agentToolId: tool.agentToolId }).delete();
    const gone = await httpTools(asOwner, teamId)({ agentToolId: tool.agentToolId }).get();
    expect(gone.status).toBe(404);
  });

  it('refuses a member who may not create tools', async () => {
    const { asOwner, teamId, credentialId } = await setup();
    const role = await createRole(asOwner, 'MKT', {
      name: 'Tool reader',
      permissions: { agent_tools: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    expect((await httpTools(asMember, teamId).post(body(credentialId))).status).toBe(403);
  });
});
