import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/server/validators/ajv';
import type { JsonSchemaType } from '@modelcontextprotocol/server';
import { auth } from '@repo/auth';
import { app, authedApi, ownWorkspaceId, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { buildMcpServer } from '../../server';
import { callTool } from '../helpers';

const clients: Client[] = [];

async function connect(userId: string) {
  const { key } = await auth.api.createApiKey({ body: { userId, name: 'structured-results' } });
  const server = await buildMcpServer(app, { kind: 'api-key', apiKey: key }, userId);
  const client = new Client({ name: 'structured-results-test', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  clients.push(client);
  return client;
}

describe('MCP structured results through the SDK client', () => {
  beforeEach(resetDb);
  afterEach(async () => {
    await Promise.all(clients.splice(0).map((client) => client.close()));
  });

  it('gives an MCP client the count a column delete confirms', async () => {
    const user = await signUpTestUser();
    const client = await connect(user.userId);
    await callTool(client, { name: 'create_project', arguments: { key: 'MKT', name: 'M' } });
    const project = authedApi(user.cookie).projects({ projectKey: 'MKT' });
    const columnId = (await project.get()).data!.columns[0].id;
    await project.issues.post({ columnId, title: 'Task' });

    const counted = await callTool(client, {
      name: 'get_column_issue_count',
      arguments: { projectKey: 'MKT', columnId },
    });

    expect(counted.structuredContent).toMatchObject({ data: { total: 1, archived: 0 } });
  });

  it('compiles every advertised output schema and validates object, array, and empty results', async () => {
    const user = await signUpTestUser();
    const client = await connect(user.userId);
    const listed = await client.listTools();
    expect(listed.tools.length).toBeGreaterThan(0);
    const withoutSchema = listed.tools.filter((tool) => tool.outputSchema === undefined);
    expect(withoutSchema.map((tool) => tool.name).sort()).toEqual([
      'view_attachment',
      'view_document_asset',
      'view_initiative_images',
      'view_issue_images',
    ]);
    expect(
      listed.tools.every((tool) => !tool.outputSchema || tool.outputSchema.type === 'object'),
    ).toBe(true);

    const created = await callTool(client, {
      name: 'create_project',
      arguments: { key: 'RESULT', name: 'Structured results' },
    });
    expect(created.isError).toBe(false);
    expect(created.structuredContent).toMatchObject({
      ok: true,
      status: 201,
      data: { key: 'RESULT', name: 'Structured results' },
    });
    const text = created.content[0];
    expect(text.type).toBe('text');
    if (text.type === 'text')
      expect(JSON.parse(text.text)).toEqual(created.structuredContent?.data);

    const projects = await callTool(client, { name: 'list_projects' });
    expect(projects.structuredContent).toMatchObject({
      ok: true,
      status: 200,
      data: [{ key: 'RESULT' }],
    });

    const deleted = await callTool(client, {
      name: 'delete_project',
      arguments: { projectKey: 'RESULT' },
    });
    expect(deleted.isError).toBe(false);
    expect(deleted.content).toEqual([{ type: 'text', text: '' }]);
    expect(deleted.structuredContent).toEqual({ ok: true, status: 204, data: null });
  });

  // A client that checks arguments with Ajv refuses a tool whose schema it cannot compile,
  // even for a call with no arguments (#805).
  it('compiles every advertised input schema in the SDK validator', async () => {
    const user = await signUpTestUser();
    const client = await connect(user.userId);
    const validator = new AjvJsonSchemaValidator();
    const refused: string[] = [];
    for (const tool of (await client.listTools()).tools) {
      try {
        validator.getValidator(tool.inputSchema as JsonSchemaType);
      } catch {
        refused.push(tool.name);
      }
    }
    expect(refused).toEqual([]);
  });

  it('creates a checklist batch through the SDK and returns a validated array result', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    await createProject(api, { key: 'MKT', name: 'Marketing' });
    const view = await api.projects({ projectKey: 'MKT' }).get();
    const issue = await api.projects({ projectKey: 'MKT' }).issues.post({
      columnId: view.data!.columns[0].id,
      title: 'Release',
    });
    const checklist = await api
      .issues({ issueId: issue.data!.id })
      .checklists.post({ title: 'Steps' });
    const client = await connect(owner.userId);
    const listed = await client.listTools();
    const tool = listed.tools.find((entry) => entry.name === 'create_checklist_items');
    expect(tool?.inputSchema.properties?.items).toMatchObject({
      type: 'array',
      minItems: 1,
      maxItems: 100,
    });
    const items = [{ content: 'Tag release' }, { content: 'Publish notes' }];
    const result = await callTool(client, {
      name: 'create_checklist_items',
      arguments: { checklistId: checklist.data!.id, items },
    });
    expect(result.isError).toBe(false);
    expect(result.structuredContent).toMatchObject({ ok: true, status: 201, data: items });
    const invalid = await callTool(client, {
      name: 'create_checklist_items',
      arguments: { checklistId: checklist.data!.id, items: [] },
    });
    expect(invalid.isError).toBe(true);
    expect(invalid.structuredContent).toMatchObject({ ok: false, status: 400 });
    const read = await api.issues({ issueId: issue.data!.id }).get();
    expect(read.data!.checklists[0].items).toMatchObject(items);
    expect(read.data!.checklists[0].items).toHaveLength(2);
  });

  it('validates structured validation, conflict, and permission errors without changing their text', async () => {
    const owner = await signUpTestUser();
    const api = authedApi(owner.cookie);
    await createProject(api, { key: 'PRIVATE', name: 'Private project' });
    const client = await connect(owner.userId);
    await client.listTools();
    for (const [args, status] of [
      [{ key: 'MISSING' }, 400],
      [{ key: 'PRIVATE', name: 'Duplicate' }, 409],
    ] as const) {
      const result = await callTool(client, { name: 'create_project', arguments: args });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        ok: false,
        status,
        error: { code: `HTTP_${status}`, retryable: false, retryAfterSeconds: null },
      });
      const content = result.content[0];
      if (content.type === 'text') {
        expect(JSON.parse(content.text).error).toBe(
          (result.structuredContent?.error as { message: string }).message,
        );
      }
    }

    const outsider = await signUpTestUser();
    const otherClient = await connect(outsider.userId);
    await otherClient.listTools();
    const forbidden = await callTool(otherClient, {
      name: 'get_project',
      arguments: { projectKey: 'PRIVATE' },
    });
    expect(forbidden.isError).toBe(true);
    expect(forbidden.structuredContent).toMatchObject({
      ok: false,
      status: 403,
      error: { code: 'HTTP_403', retryable: false },
    });
  });

  it('returns the same error envelope for missing team arguments and unknown tools', async () => {
    const user = await signUpTestUser();
    await authedApi(user.cookie).teams.post({
      name: 'Another team',
      slug: 'another-team',
      workspaceId: await ownWorkspaceId(authedApi(user.cookie)),
    });
    const client = await connect(user.userId);
    await client.listTools();
    const missing = await callTool(client, { name: 'list_ai_agents' });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent).toMatchObject({
      ok: false,
      status: 400,
      error: { code: 'HTTP_400', retryable: false },
    });
    expect(missing.content[0]).toMatchObject({
      type: 'text',
      text: expect.stringContaining('teamId'),
    });

    const unknown = await callTool(client, { name: 'unknown_tool' });
    expect(unknown.isError).toBe(true);
    expect(unknown.content).toEqual([{ type: 'text', text: 'Unknown tool: unknown_tool' }]);
    expect(unknown.structuredContent).toMatchObject({
      ok: false,
      status: 404,
      error: { code: 'HTTP_404', retryable: false },
    });
  });

  describe('compact results', () => {
    async function setup() {
      const owner = await signUpTestUser();
      const api = authedApi(owner.cookie);
      await createProject(api, { key: 'MKT', name: 'Marketing' });
      const columns = (await api.projects({ projectKey: 'MKT' }).get()).data!.columns;
      const issue = (
        await api.projects({ projectKey: 'MKT' }).issues.post({
          columnId: columns[0].id,
          title: 'Release',
          description: 'A long specification the caller already has.',
        })
      ).data!;
      const client = await connect(owner.userId);
      await client.listTools();
      return { api, client, columns, issue };
    }

    // The text block and structuredContent carry the same data.
    function dataOf(result: Awaited<ReturnType<typeof callTool>>) {
      const text = result.content[0];
      expect(text.type).toBe('text');
      if (text.type === 'text')
        expect(JSON.parse(text.text)).toEqual(result.structuredContent?.data);
      return result.structuredContent?.data;
    }

    it('returns the compact result of an update by default, without empty values', async () => {
      const { client, columns, issue } = await setup();

      const result = await callTool(client, {
        name: 'update_issue',
        arguments: { issueId: issue.id, columnId: columns[1].id },
      });

      expect(result.isError).toBe(false);
      expect(dataOf(result)).toEqual({
        id: issue.id,
        identifier: issue.identifier,
        columnId: columns[1].id,
        updatedAt: expect.any(String),
      });
    });

    it('returns the compact result of a create, an archive, a restore and a move', async () => {
      const { api, client, columns } = await setup();
      const target = (await createProject(api, { key: 'OPS', name: 'Operations' })).data!;
      const short = {
        id: expect.any(Number),
        identifier: expect.any(String),
        columnId: expect.any(Number),
        updatedAt: expect.any(String),
      };

      const created = dataOf(
        await callTool(client, {
          name: 'create_issue',
          arguments: { projectKey: 'MKT', columnId: columns[0].id, title: 'Draft' },
        }),
      ) as { id: number };
      expect(created).toEqual(short);
      for (const name of ['archive_issue', 'restore_issue']) {
        expect(
          dataOf(await callTool(client, { name, arguments: { issueId: created.id } })),
        ).toEqual(short);
      }
      const moved = dataOf(
        await callTool(client, {
          name: 'move_issue',
          arguments: { issueId: created.id, projectId: target.id },
        }),
      );
      expect(moved).toEqual(short);
      expect(moved).toMatchObject({ identifier: expect.stringMatching(/^OPS-/) });
    });

    it('returns the full issue when the call sets view full', async () => {
      const { client, columns, issue } = await setup();

      const result = await callTool(client, {
        name: 'update_issue',
        arguments: { issueId: issue.id, columnId: columns[1].id, view: 'full' },
      });

      expect(result.isError).toBe(false);
      expect(dataOf(result)).toMatchObject({
        id: issue.id,
        columnId: columns[1].id,
        title: 'Release',
        description: 'A long specification the caller already has.',
        movedByAutomation: [],
      });
    });

    it('lists the issues the subtask automations moved in the compact result', async () => {
      const { api, client, columns, issue } = await setup();
      const subtask = (
        await api
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: columns[0].id, title: 'Step', parentId: issue.id })
      ).data!;
      await api
        .projects({ projectKey: 'MKT' })
        .settings.subtasks.patch({ completeParent: false, closeSubtasks: true });
      const done = columns.find((column) => column.stateType === 'completed')!;

      const result = await callTool(client, {
        name: 'update_issue',
        arguments: { issueId: issue.id, columnId: done.id },
      });

      expect(dataOf(result)).toMatchObject({
        id: issue.id,
        columnId: done.id,
        movedByAutomation: [{ id: subtask.id, identifier: subtask.identifier, columnId: done.id }],
      });
    });

    it('cuts every row of an issue list unless the call sets view full', async () => {
      const { api, client, columns, issue } = await setup();
      const label = (
        await api.projects({ projectKey: 'MKT' }).labels.post({ name: 'Launch', color: '#ff0000' })
      ).data!;
      await api.issues({ issueId: issue.id }).patch({ labelIds: [label.id], priority: 'high' });

      const compact = dataOf(
        await callTool(client, { name: 'list_issues', arguments: { projectKey: 'MKT' } }),
      );
      expect(compact).toEqual([
        {
          id: issue.id,
          identifier: issue.identifier,
          title: 'Release',
          columnId: columns[0].id,
          labelIds: [label.id],
          priority: 'high',
        },
      ]);

      const full = dataOf(
        await callTool(client, {
          name: 'list_issues',
          arguments: { projectKey: 'MKT', view: 'full' },
        }),
      );
      expect(full).toEqual([
        expect.objectContaining({ id: issue.id, column: expect.any(Object), parentId: null }),
      ]);
    });

    it('pages list_issues with startingAfter in compact and full results', async () => {
      const { api, client, columns, issue } = await setup();
      const last = (
        await api
          .projects({ projectKey: 'MKT' })
          .issues.post({ columnId: columns[0].id, title: 'Next issue' })
      ).data!;
      const list = (args: Record<string, unknown> = {}) =>
        callTool(client, {
          name: 'list_issues',
          arguments: { projectKey: 'MKT', sort: 'position', limit: 1, ...args },
        });

      const first = await list();
      expect(first.structuredContent).toEqual({ ok: true, status: 200, data: dataOf(first) });
      expect(dataOf(first)).toEqual([
        { id: issue.id, identifier: issue.identifier, title: 'Release', columnId: columns[0].id },
      ]);
      for (const startingAfter of [0, '', null]) {
        const page = await list({ startingAfter });
        expect(page.structuredContent).toEqual(first.structuredContent);
      }
      const next = await list({ startingAfter: issue.id, view: 'full' });
      expect(next.isError).toBe(false);
      expect(dataOf(next)).toEqual([
        expect.objectContaining({ id: last.id, column: expect.any(Object), parentId: null }),
      ]);
      const end = await list({ startingAfter: last.id });
      expect(end.structuredContent).toEqual({ ok: true, status: 200, data: [] });
      expect(dataOf(end)).toEqual([]);
    });

    it('rejects malformed startingAfter values before query serialization', async () => {
      const { client, issue } = await setup();
      for (const startingAfter of [false, [issue.id], String(issue.id)]) {
        const result = await callTool(client, {
          name: 'list_issues',
          arguments: { projectKey: 'MKT', startingAfter },
        });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ ok: false, status: 400 });
      }
    });

    it('returns an MCP error instead of restarting for an invalid startingAfter', async () => {
      const { api, client, issue } = await setup();
      expect((await api.issues({ issueId: issue.id }).archive.post()).status).toBe(200);
      for (const startingAfter of [issue.id, -1, 1.5, 2_147_483_648]) {
        const result = await callTool(client, {
          name: 'list_issues',
          arguments: { projectKey: 'MKT', startingAfter },
        });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({ ok: false, status: 400 });
      }
    });

    it('cuts every row of the project list unless the call sets view full', async () => {
      const { api, client } = await setup();
      const { project } = (await api.projects({ projectKey: 'MKT' }).get()).data!;
      const list = async (args: Record<string, unknown>) =>
        dataOf(await callTool(client, { name: 'list_projects', arguments: args }));
      const row = {
        id: project.id,
        key: 'MKT',
        ref: project.ref,
        name: 'Marketing',
        description: '',
        teamId: project.teamId,
        teamName: project.teamName,
        role: 'owner',
        lastActivityAt: expect.any(String),
        isFavorite: false,
        isHidden: false,
      };

      expect(await list({})).toEqual([row]);
      expect(await list({ permissions: 'true' })).toEqual([
        { ...row, permissions: expect.objectContaining({ work_items: expect.any(Object) }) },
      ]);
      expect(await list({ view: 'full' })).toEqual([
        expect.objectContaining({ id: project.id, cyclesEnabled: true, archivedAt: null }),
      ]);
    });

    it('offers the view argument on compact tools only', async () => {
      const { client } = await setup();
      const { tools } = await client.listTools();
      const withView = tools
        .filter((tool) => 'view' in (tool.inputSchema.properties ?? {}))
        .map((tool) => tool.name)
        .sort();

      expect(withView).toEqual([
        'archive_issue',
        'create_issue',
        'list_issues',
        'list_issues_all_projects',
        'list_projects',
        'move_issue',
        'restore_issue',
        'search_issues',
        'search_issues_all_projects',
        'update_issue',
      ]);
    });
  });
});
