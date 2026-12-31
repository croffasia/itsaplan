import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { z } from 'zod';
import { setExtraIntegrations, type Integration } from '@repo/agent-tools';
import { pinnedFetch, type OwnFileAccess } from '@repo/net';
import { app, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { createAgent } from '#tests/helpers/agents';
import { createCredential } from '#tests/helpers/integrations';
import { mcpRpc } from '#tests/helpers/mcp';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { runAgent } from '../../../core/runtime';
import { getMastra } from '../../../core/runtime/observability';
import { actFor } from '../../../core/run-initiator';
import { agentToolSet } from '../../service';

// A configured tool that downloads a file opens an attachment of this instance as its agent,
// while the storage settings require sign-in for attachments.

const PDF = new URL('../../../../chat-attachments/__tests__/fixtures/text.pdf', import.meta.url);

// Stands for a tool that sends a file to another service.
const sender: Integration = {
  key: 'sender',
  label: 'Sender',
  credentialSchema: [],
  tools: [
    {
      key: 'sender_send',
      label: 'Send a file',
      description: 'Sends a file',
      effect: 'send',
      inputSchema: z.object({ url: z.string(), as: z.string().optional() }),
      execute: async (_credential, input) => {
        const ownFiles = (input.as ?? 'caller') as OwnFileAccess;
        const res = await pinnedFetch(String(input.url), { publicOnly: true, ownFiles });
        if (!res.ok) throw new Error(`status ${res.status}`);
        return { bytes: (await res.arrayBuffer()).byteLength };
      },
    },
  ],
};

interface Message {
  role: string;
  content: unknown;
}

// An OpenAI-compatible model that makes one pdf_read call for `url`, then answers. It keeps what
// the tool answered.
let url: string | null = null;
let toolAnswer = '';

async function reply(request: Request): Promise<Response> {
  const { messages } = (await request.json()) as { messages: Message[] };
  const answered = messages.find(({ role }) => role === 'tool');
  if (answered) toolAnswer = JSON.stringify(answered.content);
  const message = answered
    ? { role: 'assistant', content: 'Done.' }
    : {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'pdf_read', arguments: JSON.stringify({ url }) },
          },
        ],
      };
  return Response.json({
    id: 'x',
    object: 'chat.completion',
    created: 0,
    model: 'm',
    choices: [{ index: 0, finish_reason: answered ? 'stop' : 'tool_calls', message }],
    usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
  });
}

describe('a configured tool that opens an attachment', () => {
  const apiUrl = process.env.API_URL;
  let model: ReturnType<typeof Bun.serve>;
  let server: ReturnType<typeof Bun.serve>;

  beforeEach(async () => {
    await resetDb();
    setExtraIntegrations([sender]);
    toolAnswer = '';
    model = Bun.serve({ port: 0, fetch: reply });
    server = Bun.serve({ port: 0, fetch: (request) => app.handle(request) });
    process.env.API_URL = `http://localhost:${server.port}`;
  });

  afterEach(async () => {
    setExtraIntegrations();
    process.env.API_URL = apiUrl;
    await Promise.all([model.stop(true), server.stop(true)]);
    await getMastra().observability.flush();
  });

  const pdf = async () =>
    new File([await Bun.file(PDF).bytes()], 'notes.pdf', { type: 'application/pdf' });

  async function addFile(client: Api, projectKey: string, internal = false) {
    const inProject = client.projects({ projectKey });
    const { columns } = (await inProject.get()).data!;
    const issue = (await inProject.issues.post({ columnId: columns[0].id, title: 'Task' })).data!;
    const file = await client
      .issues({ issueId: issue.id })
      .attachments.post({ file: await pdf(), internal });
    return `${process.env.API_URL}${file.data!.url}`;
  }

  // On an initiative led by the team of both projects.
  async function addInitiativeFile(client: Api) {
    const initiative = await client
      .projects({ projectKey: 'MKT' })
      .initiatives.post({ title: 'Launch' });
    const file = await client
      .initiatives({ initiativeId: initiative.data!.id })
      .attachments.post({ file: await pdf() });
    return `${process.env.API_URL}${file.data!.url}`;
  }

  // An agent with both tools that works in two projects of one team.
  async function setup(kind: 'internal' | 'external' = 'internal') {
    const owner = await signUpTestUser({ name: 'Owner' });
    const asOwner: Api = authedApi(owner.cookie);
    const project = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
    const other = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
    await asOwner.god['storage-settings'].put({ requireAttachmentAuth: true });
    const team = asOwner.teams({ teamId: project.teamId });
    const agentToolIds = await Promise.all(
      ['pdf_read', 'sender_send'].map(
        async (toolKey) => (await team['agent-tools'].post({ toolKey })).data!.id,
      ),
    );
    const { agent, apiKey } = (
      await createAgent(asOwner, 'MKT', {
        name: 'Bot',
        username: 'bot',
        kind,
        projectIds: [project.id, other.id],
        ...(kind === 'internal'
          ? {
              model: 'any-model',
              modelCredentialId: await createCredential(asOwner, 'MKT', {
                integrationKey: 'openai-compatible',
                credential: { apiKey: 'sk-test', baseUrl: `http://localhost:${model.port}/v1` },
              }),
            }
          : {}),
      })
    ).data!;
    await team['ai-agents']({ agentId: agent.id })['tool-configs'].put({ agentToolIds });
    return { owner, asOwner, project, other, team, agent, apiKey: apiKey! };
  }

  it('reads in a run a file of an issue the agent reads', async () => {
    const { owner, asOwner, project, agent } = await setup();
    url = await addFile(asOwner, 'MKT');
    expect((await fetch(url)).status).toBe(401);

    await runAgent(agent.id, [project.id], 'Read the file', { callerUserId: owner.userId });

    expect(toolAnswer).toContain('Release Notes');
  });

  it('reads in a run a file of an initiative the agent reads', async () => {
    const { owner, asOwner, project, agent } = await setup();
    url = await addInitiativeFile(asOwner);
    expect((await fetch(url)).status).toBe(401);

    await runAgent(agent.id, [project.id], 'Read the file', { callerUserId: owner.userId });

    expect(toolAnswer).toContain('Release Notes');
  });

  it('reads no file outside the projects of the run', async () => {
    const { owner, asOwner, project, agent } = await setup();
    url = await addFile(asOwner, 'OPS');

    await runAgent(agent.id, [project.id], 'Read the file', { callerUserId: owner.userId });

    expect(toolAnswer).toContain('status 403');
  });

  it('reads an internal file only for a person who reads internal comments', async () => {
    const { owner, asOwner, project, agent } = await setup();
    const role = await createRole(asOwner, 'MKT', {
      name: 'Client',
      permissions: { work_items: { read: true } },
    });
    const client = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
    const input = { url: await addFile(asOwner, 'MKT', true) };
    const read = (await agentToolSet(agent)).find(({ name }) => name === 'pdf_read')!;
    const readFor = (initiator: string) =>
      actFor({ initiator, runId: null, projectIds: [project.id] }, () => read.run(input));

    expect(await readFor(owner.userId)).toMatchObject({ pageCount: expect.any(Number) });
    await expect(readFor(client.userId)).rejects.toThrow('status 404');
  });

  it('reads a file for an external agent while MCP is on for its project', async () => {
    const { asOwner, project, team, apiKey } = await setup('external');
    const args = { name: 'pdf_read', arguments: { url: await addFile(asOwner, 'MKT') } };

    const read = await mcpRpc(apiKey, 'tools/call', args);
    expect(read.content[0].text).toContain('Release Notes');

    await team.mcp.patch({ projects: [{ projectId: project.id, enabled: false }] });
    const refused = await mcpRpc(apiKey, 'tools/call', args);
    expect(refused.content[0].text).toContain('status 403');
  });

  it('reads in a run a file of a project MCP is off for', async () => {
    const { owner, asOwner, project, team, agent } = await setup();
    await team.mcp.patch({ enabled: false, projects: [{ projectId: project.id, enabled: false }] });
    url = await addFile(asOwner, 'MKT');

    await runAgent(agent.id, [project.id], 'Read the file', { callerUserId: owner.userId });

    expect(toolAnswer).toContain('Release Notes');
  });

  it('reads an initiative file for an external agent while MCP is on for a project of its team', async () => {
    const { asOwner, project, other, team, apiKey } = await setup('external');
    const args = { name: 'pdf_read', arguments: { url: await addInitiativeFile(asOwner) } };
    const turnOff = (projectId: number) =>
      team.mcp.patch({ projects: [{ projectId, enabled: false }] });

    await turnOff(project.id);
    const read = await mcpRpc(apiKey, 'tools/call', args);
    expect(read.content[0].text).toContain('Release Notes');

    await turnOff(other.id);
    const refused = await mcpRpc(apiKey, 'tools/call', args);
    expect(refused.content[0].text).toContain('status 404');
  });

  it('holds an approved call of an external agent to the MCP switches of a direct one', async () => {
    const { asOwner, project, team, apiKey } = await setup('external');
    const args = { name: 'sender_send', arguments: { url: await addFile(asOwner, 'MKT') } };
    const asksFirst = (ask: boolean) =>
      team['approval-actions'].put({ actions: ['sender_send'], ask });
    const direct = async () => {
      await asksFirst(false);
      return (await mcpRpc(apiKey, 'tools/call', args)).content[0].text;
    };
    // Asks while MCP is on, and is approved after `change`.
    const approvedAfter = async (change: () => Promise<unknown>) => {
      await asksFirst(true);
      await mcpRpc(apiKey, 'tools/call', args);
      const open = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
      const approvalId = open.data!.items[0].id;
      await change();
      const decided = await asOwner['agent-approvals']({ approvalId }).decision.post({
        approve: true,
      });
      return decided.data;
    };

    expect(await approvedAfter(() => Promise.resolve())).toMatchObject({ failed: false });
    expect(await direct()).toContain('bytes');

    const setProject = (enabled: boolean) =>
      team.mcp.patch({ projects: [{ projectId: project.id, enabled }] });
    expect(await approvedAfter(() => setProject(false))).toMatchObject({
      failed: true,
      result: 'status 403',
    });
    expect(await direct()).toContain('status 403');

    await setProject(true);
    expect(await approvedAfter(() => team.mcp.patch({ enabled: false }))).toMatchObject({
      failed: true,
      result: 'MCP is disabled for this team',
    });
    expect(await direct()).toContain('Unknown tool');
  });

  it('opens a file as anyone only while attachments are public, without a request', async () => {
    const { asOwner, agent } = await setup();
    const file = await addFile(asOwner, 'MKT');
    const send = (await agentToolSet(agent)).find(({ name }) => name === 'sender_send')!;
    await server.stop(true);

    await expect(send.run({ url: file, as: 'anyone' })).rejects.toThrow('status 401');
    await asOwner.god['storage-settings'].put({ requireAttachmentAuth: false });
    expect(await send.run({ url: file, as: 'anyone' })).toMatchObject({
      bytes: Bun.file(PDF).size,
    });
  });

  it('keeps an approved call to the projects of the work it was made in', async () => {
    const { owner, asOwner, project, team, agent } = await setup();
    await team['approval-actions'].put({ actions: ['sender_send'], ask: true });
    const send = (await agentToolSet(agent)).find(({ name }) => name === 'sender_send')!;
    const approved = async (fileUrl: string) => {
      const work = { initiator: owner.userId, runId: null, projectIds: [project.id] };
      await expect(actFor(work, () => send.run({ url: fileUrl }))).rejects.toThrow('approval');
      const open = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
      const approvalId = open.data!.items[0].id;
      return (await asOwner['agent-approvals']({ approvalId }).decision.post({ approve: true }))
        .data;
    };

    expect(await approved(await addFile(asOwner, 'MKT'))).toMatchObject({ failed: false });
    expect(await approved(await addFile(asOwner, 'OPS'))).toMatchObject({ failed: true });
  });
});
