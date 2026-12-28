import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { TasksClientExtension } from '@modelcontextprotocol/client/ext/tasks';
import { createAgent } from '#tests/helpers/agents';
import { app, authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// A client that waits for a person's decision through MCP tasks.

const clients: Client[] = [];

async function connect(key: string, search: string) {
  const tasks = new TasksClientExtension();
  const client = new Client(
    { name: 'approval-tasks-test', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } }, extensions: [tasks] },
  );
  const transport = new StreamableHTTPClientTransport(new URL(`http://localhost/mcp${search}`), {
    requestInit: { headers: { authorization: `Bearer ${key}` } },
    fetch: async (url, init) => app.handle(new Request(url, init)),
  });
  await client.connect(transport);
  clients.push(client);
  return tasks;
}

async function setup(search = '?tools=all') {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  const { teamId } = (await createProject(api, { key: 'MKT', name: 'Marketing' })).data!;
  await api.teams({ teamId })['approval-actions'].put({ actions: ['delete_issue'], ask: true });
  const project = api.projects({ projectKey: 'MKT' });
  const { columns } = (await project.get()).data!;
  const issue = await project.issues.post({ columnId: columns[0].id, title: 'Old one' });
  const agentKey = async (username: string) =>
    (await createAgent(api, 'MKT', { name: username, username, kind: 'external' })).data!.apiKey!;
  const tasks = await connect(await agentKey('bot'), search);
  const issueId = issue.data!.id;
  const asked = await tasks.callTool(
    search === '?tools=all'
      ? { name: 'delete_issue', arguments: { issueId } }
      : {
          name: 'execute_destructive',
          arguments: { name: 'delete_issue', arguments: { issueId } },
        },
  );
  if (asked.kind !== 'task') throw new Error('The call was not answered with a task');
  const [request] = (await api['agent-approvals'].get({ query: {} })).data!.items;
  const decide = (approve: boolean, comment?: string) =>
    api['agent-approvals']({ approvalId: request.id }).decision.post({ approve, comment });
  const waited = () => tasks.waitFor(asked.task.taskId, { pollIntervalMs: 5 });
  return { api, issueId, tasks, task: asked.task, request, decide, waited, agentKey };
}

describe('approval over MCP tasks', () => {
  beforeEach(resetDb);
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  for (const search of ['?tools=all', '']) {
    it(`gives the waiting client the result of the action, tools "${search}"`, async () => {
      const { api, issueId, tasks, task, decide, waited } = await setup(search);
      expect((await tasks.get(task.taskId)).status).toBe('working');

      const done = waited();
      await decide(true, 'Fine');
      const settled = await done;
      expect(settled).toMatchObject({
        status: 'completed',
        result: { structuredContent: { ok: true, data: { decidedBy: 'Owner', comment: 'Fine' } } },
      });
      expect((await api.issues({ issueId }).get()).status as number).toBe(404);
    });
  }

  it('gives it the comment of a rejection as an error', async () => {
    const { decide, waited } = await setup();
    await decide(false, 'Archive it');
    const settled = await waited();
    expect(settled).toMatchObject({ status: 'completed', result: { isError: true } });
    expect(JSON.stringify(settled)).toContain('Archive it');
  });

  it('cancels the request when the client stops waiting', async () => {
    const { api, tasks, task, request, decide } = await setup();
    await tasks.cancel(task.taskId);

    const read = await api['agent-approvals']({ approvalId: request.id }).get();
    expect(read.data!.status).toBe('canceled');
    expect((await decide(true)).status as number).toBe(409);
    expect((await tasks.get(task.taskId)).status).toBe('cancelled');
  });

  it('is hidden from another agent', async () => {
    const { task, agentKey } = await setup();
    const other = await connect(await agentKey('other'), '?tools=all');
    await expect(other.get(task.taskId)).rejects.toThrow('Task not found');
    await expect(other.cancel(task.taskId)).rejects.toThrow('Task not found');
  });
});
