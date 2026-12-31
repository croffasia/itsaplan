import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { db, aiAgent, apikey, teamMember } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { getProjectByRef } from '#modules/projects/service';
import { getAgentById, getInternalAgentApiKey } from '../../service';
import {
  actionCatalog,
  buildNamedRouteTools,
  buildRouteTools,
} from '../../runtime/tools/route-tools';
import {
  AGENT_ACTIONS,
  ALWAYS_ON_ACTIONS,
  setExtraActions,
  type ToolMeta,
} from '../../runtime/tools/catalog';
import { routeTools } from '#mcp/generate';
import { getMcpApp } from '#mcp/app-ref';
import { createRole } from '#tests/helpers/roles';
import { createAgent, projectIdOf, setAgentProjectRole } from '#tests/helpers/agents';

// The tools an internal agent runs with, built from the routes tagged mcpTool() and
// dispatched in process with the agent's own API key. What is asserted here is the
// wiring, not the routes themselves (each feature's own test covers those): which
// tools an agent gets, that a call reaches the real route as the agent, that the
// project is bound rather than supplied by the model, and that the agent's project
// role is enforced.

// The agent routes of the team the project belongs to, which is where agents live.
const agents = (api: Api, teamId: number) => api.teams({ teamId })['ai-agents'];

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { owner, asOwner, teamId: project.data!.teamId };
}

// Builds the tool set of a freshly created internal agent, the way the runtime does.
// The username only has to be unique, so it is numbered. A roleId puts the agent's
// membership of MKT on that role, which is what its calls are then checked against.
let agentSeq = 0;
async function toolsFor(asOwner: Api, tools: string[], roleId?: number) {
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Triage Bot',
    username: `triage-${++agentSeq}`,
    kind: 'internal',
    tools,
  });
  const agentId = created.data?.agent.id;
  if (agentId === undefined) throw new Error('Test agent was not created');
  if (roleId !== undefined) {
    await setAgentProjectRole(asOwner, 'MKT', created.data!.agent.userId, roleId);
  }
  return builtTools(agentId);
}

async function agentWith(asOwner: Api, tools: string[]) {
  const created = await createAgent(asOwner, 'MKT', {
    name: 'Keeper',
    username: `keeper-${++agentSeq}`,
    kind: 'internal',
    tools,
  });
  return created.data!.agent.id;
}

async function builtTools(agentId: number) {
  const project = await getProjectByRef('MKT', '');
  if (!project) throw new Error('Test project was not created');
  const agent = await getAgentById(agentId, project.teamId);
  if (!agent) throw new Error('Test agent was not found');
  const apiKey = await getInternalAgentApiKey(agent);
  return buildRouteTools([project], apiKey, agent.tools, { initiator: null, runId: null });
}

type ToolMap = Awaited<ReturnType<typeof toolsFor>>;

async function run(tools: ToolMap, key: string, input: unknown = {}): Promise<unknown> {
  const execute = tools[key]?.execute;
  if (!execute) throw new Error(`Tool ${key} is not available`);
  return execute(input as never, {} as never);
}

describe('internal agent route tools', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('grants the always-on read tools plus only the enabled actions', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, ['create_issue']);

    // Always-on reads are there without being granted...
    expect(Object.keys(tools)).toEqual(
      expect.arrayContaining(['get_project', 'search_issues', 'list_issues', 'get_issue']),
    );
    // ...the granted action is there...
    expect(tools.create_issue).toBeDefined();
    // ...and an action that was not granted is absent.
    expect(tools.delete_issue).toBeUndefined();
    expect(tools.update_issue).toBeUndefined();
    expect(tools.create_checklist_items).toBeUndefined();
  });

  it('opens an attachment: a text file as its text, an image as an image part', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const issue = await asOwner
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: view.data!.columns[0]!.id, title: 'Task' });
    const issueId = issue.data!.id;
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const image = await asOwner.issues({ issueId }).attachments.post({
      file: new File([png], 'shot.png', { type: 'image/png' }),
    });
    const note = await asOwner.issues({ issueId }).attachments.post({
      file: new File(['hello'], 'note.txt', { type: 'text/plain' }),
    });
    const tools = await toolsFor(asOwner, []);

    expect(await run(tools, 'view_attachment', { attachment: note.data!.id })).toMatchObject({
      images: [],
      others: [{ id: note.data!.id, text: 'hello' }],
    });

    const viewed = await run(tools, 'view_attachment', { attachment: image.data!.id });
    expect(await tools.view_attachment!.toModelOutput!(viewed)).toEqual({
      type: 'content',
      value: [
        {
          type: 'text',
          text: JSON.stringify({
            images: [{ id: image.data!.id, filename: 'shot.png', contentType: 'image/png' }],
            others: [],
          }),
        },
        { type: 'image-data', data: Buffer.from(png).toString('base64'), mediaType: 'image/png' },
      ],
    });
  });

  it('previews project activity only for the internal agent and retains full history', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columnId = view.data!.columns[0]!.id;
    const created = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      columnId,
      title: 'Large description',
    });
    expect(created.status).toBe(201);
    const issueId = created.data!.id;
    const description = 'Description detail. '.repeat(200);
    const updated = await asOwner.issues({ issueId }).patch({ description });
    expect(updated.status).toBe(200);
    const tools = await toolsFor(asOwner, []);

    const result = await run(tools, 'get_project_activity', { action: 'description', limit: 1 });
    expect(result).toMatchObject({
      items: [
        {
          issueId,
          action: 'description',
          payload: { to: { value: description.slice(0, 1000) } },
          truncatedFields: [{ field: 'payload.to.value', originalLength: description.length }],
        },
      ],
      nextCursor: null,
    });

    const rest = await asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get({
      query: { action: 'description' },
    });
    expect(rest.data?.items[0]?.payload.to?.value).toBe(description);
    expect(rest.data?.items[0]).not.toHaveProperty('truncatedFields');
    expect(await run(tools, 'list_issue_activity', { issueId })).toMatchObject({
      items: expect.arrayContaining([
        expect.objectContaining({
          action: 'description',
          payload: { to: { value: description } },
        }),
      ]),
    });
    expect(await run(tools, 'get_issue', { issueId })).toMatchObject({ description });
  });

  it('keeps project activity cursors and rejects a project supplied by the model', async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columnId = view.data!.columns[0]!.id;
    for (const title of ['Alpha', 'Beta']) {
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({ columnId, title });
    }
    const tools = await toolsFor(asOwner, []);
    const rest = await asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get({
      query: { limit: 1 },
    });
    const first = await run(tools, 'get_project_activity', { limit: 1, projectKey: 'OPS' });
    expect(first).toMatchObject({ nextCursor: rest.data!.nextCursor });
    const second = await run(tools, 'get_project_activity', {
      limit: 1,
      cursor: JSON.stringify(rest.data!.nextCursor),
    });
    expect(second).toMatchObject({
      items: [expect.objectContaining({ issueTitle: 'Alpha' })],
      nextCursor: null,
    });
  });

  it('preserves project activity errors for an agent without dashboard read permission', async () => {
    const { asOwner } = await setup();
    const role = await createRole(asOwner, 'MKT', {
      name: 'No dashboards',
      permissions: { dashboards: { read: false } },
    });
    expect(role.status).toBe(201);
    const tools = await toolsFor(asOwner, [], role.data!.id);
    expect(await run(tools, 'get_project_activity')).toMatchObject({ error: expect.anything() });
  });

  it('reaches the real route: a create lands in the project, authored by the agent', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columnId = view.data?.columns[0]?.id;
    if (columnId === undefined) throw new Error('Test project has no columns');
    const tools = await toolsFor(asOwner, ['create_issue']);

    const created = await run(tools, 'create_issue', { columnId, title: 'Prepare launch' });
    expect(created).toMatchObject({ identifier: expect.stringMatching(/^MKT-/) });

    // The issue is really there, read back through the API.
    const found = await asOwner.projects({ projectKey: 'MKT' }).issues.search.get({ query: {} });
    expect(found.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: 'Prepare launch' })]),
    );
  });

  it('returns the compact result of an issue write unless the agent asks for view full', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const [todo, next] = view.data!.columns;
    const issue = (
      await asOwner.projects({ projectKey: 'MKT' }).issues.post({
        columnId: todo.id,
        title: 'Prepare launch',
        description: 'Long notes',
      })
    ).data!;
    const tools = await toolsFor(asOwner, ['update_issue']);

    expect(await run(tools, 'update_issue', { issueId: issue.id, columnId: next.id })).toEqual({
      id: issue.id,
      identifier: issue.identifier,
      columnId: next.id,
      updatedAt: expect.any(String),
    });
    expect(
      await run(tools, 'update_issue', { issueId: issue.id, columnId: todo.id, view: 'full' }),
    ).toMatchObject({ id: issue.id, columnId: todo.id, description: 'Long notes' });
  });

  it('binds projectKey: it is not asked of the model and cannot be redirected', async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columnId = view.data?.columns[0]?.id;
    if (columnId === undefined) throw new Error('Test project has no columns');
    const tools = await toolsFor(asOwner, ['create_issue']);

    // The argument the agent's project supplies is not part of the tool's schema.
    const schema = tools.create_issue?.inputSchema as unknown as {
      getJsonSchema(): { properties: Record<string, unknown> };
    };
    expect(Object.keys(schema.getJsonSchema().properties)).not.toContain('projectKey');

    // Naming another project in the arguments does not move the write there.
    await run(tools, 'create_issue', { columnId, title: 'Stray', projectKey: 'OPS' });
    const ops = await asOwner.projects({ projectKey: 'OPS' }).issues.search.get({ query: {} });
    expect(ops.data).toEqual([]);
    const mkt = await asOwner.projects({ projectKey: 'MKT' }).issues.search.get({ query: {} });
    expect(mkt.data).toEqual([expect.objectContaining({ title: 'Stray' })]);
  });

  it('hides visibility on note boards: the agent only creates boards the project sees', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, ['create_note_board']);

    const schema = tools.create_note_board?.inputSchema as unknown as {
      getJsonSchema(): { properties: Record<string, unknown> };
    };
    expect(Object.keys(schema.getJsonSchema().properties)).not.toContain('visibility');

    // Asking for it anyway does not make the board the agent's own.
    await run(tools, 'create_note_board', { name: 'Ideas', visibility: 'private' });
    const boards = await asOwner.projects({ projectKey: 'MKT' })['note-boards'].get({ query: {} });
    expect(boards.data).toEqual([expect.objectContaining({ name: 'Ideas', ownerUserId: null })]);
  });

  it('carries the board read with the board update, which replaces the canvas whole', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, ['update_note_board']);

    expect(tools.get_note_board).toBeDefined();
    // The read comes with the update, not with any other note board action.
    expect((await toolsFor(asOwner, ['create_note_board'])).get_note_board).toBeUndefined();
  });

  describe("an extension's actions", () => {
    const watchHooks: ToolMeta = {
      key: 'list_webhooks',
      group: 'automation',
      label: 'Read webhooks',
      description: 'List the webhooks of the project.',
      always: false,
      needs: ['get_webhook_stats'],
    };
    const readViews: ToolMeta = {
      key: 'list_views',
      group: 'automation',
      label: 'Read views',
      description: 'List the views of the project.',
      always: true,
    };

    afterEach(() => setExtraActions([]));

    it('grants an enabled action with what it needs, and an always-on one to every agent', async () => {
      setExtraActions([watchHooks, readViews]);
      const { asOwner } = await setup();

      const granted = await toolsFor(asOwner, ['list_webhooks']);
      expect(granted.list_webhooks).toBeDefined();
      expect(granted.get_webhook_stats).toBeDefined();
      expect(granted.list_views).toBeDefined();

      const plain = await toolsFor(asOwner, []);
      expect(plain.list_webhooks).toBeUndefined();
      expect(plain.get_webhook_stats).toBeUndefined();
      expect(plain.list_views).toBeDefined();
    });

    it('keeps a locked action on the agent, turned off but never on, and builds no tool of it', async () => {
      setExtraActions([watchHooks, readViews]);
      const { asOwner, teamId } = await setup();
      const keeper = await agentWith(asOwner, ['list_webhooks']);
      setExtraActions([
        { ...watchHooks, locked: true },
        { ...readViews, locked: true },
      ]);

      const tools = await builtTools(keeper);
      expect(tools.list_webhooks).toBeUndefined();
      expect(tools.get_webhook_stats).toBeUndefined();
      expect(tools.list_views).toBeUndefined();

      const listed = await agents(asOwner, teamId).get({ query: {} });
      expect(listed.data?.map((agent) => agent.tools)).toEqual([['list_webhooks']]);
      // A locked action is no action the agent can take.
      expect(listed.data?.[0].actionCount).toBe(ALWAYS_ON_ACTIONS.length);
      const catalog = await agents(asOwner, teamId).tools.get();
      expect(catalog.data?.find((action) => action.key === 'list_webhooks')).toMatchObject({
        group: 'automation',
        locked: true,
        permission: ['webhooks', 'read'],
      });

      const agent = agents(asOwner, teamId)({ agentId: keeper });
      expect((await agent.patch({ tools: ['list_webhooks'] })).data?.tools).toEqual([
        'list_webhooks',
      ]);
      expect((await agent.patch({ tools: [] })).data?.tools).toEqual([]);
      expect((await agent.patch({ tools: ['list_webhooks'] })).data?.tools).toEqual([]);
      const fresh = await agentWith(asOwner, ['list_webhooks']);
      expect((await agents(asOwner, teamId)({ agentId: fresh }).get()).data?.tools).toEqual([]);
    });
  });

  // A hidden argument names a field of the route's own schema. Renaming the field
  // there would leave the catalog hiding something that no longer exists, and the
  // agent would silently get the argument back.
  it('hides only arguments the routes actually take', () => {
    const table = new Map(routeTools(getMcpApp()).map((route) => [route.name, route]));
    const hidden = [...AGENT_ACTIONS, ...ALWAYS_ON_ACTIONS].flatMap((tool) =>
      (tool.overrides?.hide ?? []).map((name) => ({ key: tool.key, name })),
    );
    expect(hidden.length).toBeGreaterThan(0);

    for (const { key, name } of hidden) {
      expect(Object.keys(table.get(key)?.inputSchema.properties ?? {})).toContain(name);
    }
  });

  // The tool definitions go to the model on every step; a numeric argument written as a
  // numeric string or a number would be paid for twice.
  it('gives the model every numeric argument as a number only', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(
      asOwner,
      AGENT_ACTIONS.map((tool) => tool.key),
    );
    const schemas = Object.entries(tools).map(([key, tool]) => {
      const input = tool.inputSchema as unknown as { getJsonSchema(): unknown };
      return [key, JSON.stringify(input.getJsonSchema())] as const;
    });
    expect(schemas.length).toBeGreaterThan(0);

    for (const [key, schema] of schemas) {
      expect({ key, numericString: /"format":"(numeric|integer)"/.test(schema) }).toEqual({
        key,
        numericString: false,
      });
    }
    const getIssue = schemas.find(([key]) => key === 'get_issue')?.[1];
    expect(JSON.parse(getIssue!).properties.issueId).toEqual({ type: 'number' });
  });

  // The catalog states which role an action needs, which it can only do when it
  // carries the permission the route behind the action asserts.
  it('reports the permission of the route behind each action', () => {
    const catalog = new Map(actionCatalog().map((action) => [action.key, action.permission]));

    // A route guarded by the permission macro, and one guarded by an entity guard,
    // which names the action alone.
    expect(catalog.get('create_issue')).toEqual(['work_items', 'create']);
    expect(catalog.get('update_issue')).toEqual(['work_items', 'edit']);
    // Asserts its permission in the handler and states the same pair in its detail.
    expect(catalog.get('get_issue')).toEqual(['work_items', 'read']);

    // Everything else has one. prepare_issue_import and get_current_date have no
    // route; charts and the project itself are open to any member of the project;
    // view_attachment reads work_items or initiatives, by whose attachment it opens.
    expect([...catalog].filter(([, permission]) => !permission).map(([key]) => key)).toEqual([
      'prepare_issue_import',
      'create_chart',
      'get_current_date',
      'get_project',
      'view_attachment',
    ]);
  });

  it('links a document to an issue and an initiative, and reads each link from both sides', async () => {
    const { asOwner } = await setup();
    const project = asOwner.projects({ projectKey: 'MKT' });
    const view = await project.get();
    const issueId = (
      await project.issues.post({ columnId: view.data!.columns[0]!.id, title: 'Task' })
    ).data!.id;
    const initiativeId = (await project.initiatives.post({ title: 'Launch' })).data!.id;
    const documentId = (await project.documents.post({ title: 'Spec' })).data!.id;
    const tools = await toolsFor(asOwner, [
      'link_document_issue',
      'unlink_document_issue',
      'list_document_issues',
      'list_issue_documents',
      'link_document_initiative',
      'unlink_document_initiative',
      'list_initiative_documents',
      'list_document_initiatives',
    ]);

    expect(await run(tools, 'link_document_issue', { documentId, issueId })).toMatchObject({
      issueId,
    });
    expect(await run(tools, 'list_document_issues', { documentId })).toMatchObject([{ issueId }]);
    expect(await run(tools, 'list_issue_documents', { issueId })).toMatchObject([{ documentId }]);
    await run(tools, 'unlink_document_issue', { documentId, issueId });
    expect(await run(tools, 'list_issue_documents', { issueId })).toEqual([]);

    await run(tools, 'link_document_initiative', { documentId, initiativeId });
    expect(await run(tools, 'list_initiative_documents', { initiativeId })).toMatchObject([
      { documentId },
    ]);
    expect(await run(tools, 'list_document_initiatives', { documentId })).toMatchObject([
      { initiativeId },
    ]);
    await run(tools, 'unlink_document_initiative', { documentId, initiativeId });
    expect(await run(tools, 'list_document_initiatives', { documentId })).toEqual([]);
  });

  it('reads a comment thread of a document, replies in it and resolves it', async () => {
    const { asOwner } = await setup();
    const documents = asOwner.projects({ projectKey: 'MKT' }).documents;
    const page = (
      await documents.post({
        title: 'Plan',
        content: 'Hello world',
        contentJson: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
        },
      })
    ).data!;
    const documentId = page.id;
    const root = await asOwner.documents({ documentId }).comments.post({
      body: 'Is this right?',
      quote: 'Hello',
      from: 1,
      to: 6,
      version: page.version,
    });
    const commentId = root.data!.id;
    const tools = await toolsFor(asOwner, [
      'list_document_comments',
      'add_document_comment',
      'update_document_comment',
    ]);

    expect(await run(tools, 'list_document_comments', { documentId })).toMatchObject([
      { id: commentId, parentId: null, quote: 'Hello', body: 'Is this right?' },
    ]);
    await run(tools, 'add_document_comment', { documentId, parentId: commentId, body: 'Yes' });
    await run(tools, 'update_document_comment', { documentId, commentId, resolved: true });

    const thread = (await run(tools, 'list_document_comments', { documentId })) as {
      parentId: string | null;
      body: string;
      resolvedAt: string | null;
    }[];
    expect(thread.map((comment) => comment.body)).toEqual(['Is this right?', 'Yes']);
    expect(thread[1]!.parentId).toBe(commentId);
    expect(thread[0]!.resolvedAt).not.toBeNull();
  });

  it('deletes only an archived document', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, [
      'create_document',
      'archive_document',
      'delete_document',
    ]);
    const page = (await run(tools, 'create_document', { title: 'Draft' })) as {
      id: number;
      version: number;
    };

    expect(
      await run(tools, 'delete_document', { documentId: page.id, version: page.version }),
    ).toEqual({ error: { error: 'Archive this document before deleting it.' } });
    expect((await asOwner.documents({ documentId: page.id }).get()).status).toBe(200);

    const archived = (await run(tools, 'archive_document', {
      documentId: page.id,
      version: page.version,
    })) as { version: number };
    await run(tools, 'delete_document', { documentId: page.id, version: archived.version });
    expect((await asOwner.documents({ documentId: page.id }).get()).status).toBe(404);
  });

  it('adds a file to a document, opens it and deletes it', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, [
      'create_document',
      'add_document_asset',
      'list_document_assets',
      'view_document_asset',
      'delete_document_asset',
    ]);
    // Deleting a file takes owning its page, so the agent makes the page.
    const { id: documentId } = (await run(tools, 'create_document', { title: 'Spec' })) as {
      id: number;
    };

    const added = (await run(tools, 'add_document_asset', {
      documentId,
      filename: 'note.txt',
      contentBase64: Buffer.from('hello').toString('base64'),
      contentType: 'text/plain',
    })) as { id: string; embedUrl: string };
    expect(added.embedUrl).toStartWith('/protected-media/documents/');
    expect(await run(tools, 'list_document_assets', { documentId })).toMatchObject([
      { id: added.id },
    ]);
    expect(
      await run(tools, 'view_document_asset', { documentId, publicId: added.id }),
    ).toMatchObject({ images: [], others: [{ id: added.id, text: 'hello' }] });

    await run(tools, 'delete_document_asset', { documentId, publicId: added.id });
    expect(await run(tools, 'list_document_assets', { documentId })).toEqual([]);
  });

  it('copies a file attached in the chat into a document', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, [
      'create_document',
      'add_document_asset_from_chat',
      'view_document_asset',
    ]);
    const { id: documentId } = (await run(tools, 'create_document', { title: 'Spec' })) as {
      id: number;
    };
    const { id: chatAttachmentId } = (await run(tools, 'upload_chat_attachment', {
      filename: 'note.txt',
      contentBase64: Buffer.from('hello').toString('base64'),
    })) as { id: string };

    const copied = (await run(tools, 'add_document_asset_from_chat', {
      documentId,
      chatAttachmentId,
    })) as { id: string };
    expect(
      await run(tools, 'view_document_asset', { documentId, publicId: copied.id }),
    ).toMatchObject({ images: [], others: [{ filename: 'note.txt', text: 'hello' }] });
  });

  it("provisions a legacy agent's key once, even when many runs start together", async () => {
    const { asOwner, teamId } = await setup();
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Legacy Bot',
      username: 'legacy',
      kind: 'internal',
    });
    const agentId = created.data?.agent.id;
    const project = await getProjectByRef('MKT', '');
    if (agentId === undefined || !project) throw new Error('Test agent was not created');

    // An agent from before the key existed: no stored secret, and no place in the
    // team's member list.
    await db
      .update(aiAgent)
      .set({ apiKeyCiphertext: null, apiKeyIv: null, apiKeyAuthTag: null })
      .where(eq(aiAgent.id, agentId));
    await db.delete(apikey).where(eq(apikey.referenceId, created.data!.agent.userId));
    await db.delete(teamMember).where(eq(teamMember.userId, created.data!.agent.userId));

    const agent = await getAgentById(agentId, teamId);
    if (!agent) throw new Error('Test agent was not found');

    // Runs of the same agent race to provision it, more than the pool has connections.
    const issued = await Promise.all(
      Array.from({ length: 20 }, () => getInternalAgentApiKey(agent)),
    );
    const first = issued[0]!;

    // Every run gets the same key, and the bot user ends with exactly one key row —
    // a second would revoke a key already in use and list the agent twice.
    expect(new Set(issued).size).toBe(1);
    const keys = await db.select().from(apikey).where(eq(apikey.referenceId, agent.userId));
    expect(keys).toHaveLength(1);

    // The listing still shows the agent once, and the key works against a real route.
    const listed = await agents(asOwner, teamId).get();
    expect(listed.data?.filter((a) => a.id === agentId)).toHaveLength(1);
    const tools = buildRouteTools([project], first, agent.tools, { initiator: null, runId: null });
    expect(await run(tools, 'get_project')).toMatchObject({ columns: expect.any(Array) });
  });

  it('appends a checklist batch through the granted route tool', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const issue = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      columnId: view.data!.columns[0].id,
      title: 'Release',
    });
    const checklist = await asOwner
      .issues({ issueId: issue.data!.id })
      .checklists.post({ title: 'Steps' });
    const tools = await toolsFor(asOwner, ['create_checklist_items']);
    const items = [{ content: 'Tag release' }, { content: 'Publish notes' }];
    expect(
      await run(tools, 'create_checklist_items', { checklistId: checklist.data!.id, items }),
    ).toMatchObject(items);
    const read = await asOwner.issues({ issueId: issue.data!.id }).get();
    expect(read.data!.checklists[0].items).toMatchObject(items);
  });

  it('denies a checklist batch when the agent role cannot edit work items', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const issue = await asOwner.projects({ projectKey: 'MKT' }).issues.post({
      columnId: view.data!.columns[0].id,
      title: 'Release',
    });
    const checklist = await asOwner
      .issues({ issueId: issue.data!.id })
      .checklists.post({ title: 'Steps' });
    const role = await createRole(asOwner, 'MKT', {
      name: 'Read only',
      permissions: { work_items: { read: true, edit: false } },
    });
    const tools = await toolsFor(asOwner, ['create_checklist_items'], role.data!.id);
    expect(
      await run(tools, 'create_checklist_items', {
        checklistId: checklist.data!.id,
        items: [{ content: 'Forbidden' }],
      }),
    ).toMatchObject({ error: expect.anything() });
    const read = await asOwner.issues({ issueId: issue.data!.id }).get();
    expect(read.data!.checklists[0].items).toEqual([]);
  });

  it("enforces the agent's role: a forbidden action returns the route's error", async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columnId = view.data?.columns[0]?.id;
    if (columnId === undefined) throw new Error('Test project has no columns');

    // A role that may read work items but not create them.
    const role = await createRole(asOwner, 'MKT', {
      name: 'Read only',
      permissions: { work_items: { create: false, edit: false, read: true, delete: false } },
    });
    const roleId = role.data?.id;
    if (roleId === undefined) throw new Error('Test role was not created');

    // The action is granted on the agent, so it holds the tool...
    const tools = await toolsFor(asOwner, ['create_issue'], roleId);
    expect(tools.create_issue).toBeDefined();

    // ...but the role denies it, and the route's 403 comes back as a result the model
    // can read rather than aborting the run.
    const result = await run(tools, 'create_issue', { columnId, title: 'Denied' });
    expect(result).toMatchObject({ error: expect.anything() });

    const found = await asOwner.projects({ projectKey: 'MKT' }).issues.search.get({ query: {} });
    expect(found.data).toEqual([]);

    // A read the role does allow still works.
    const context = await run(tools, 'get_project');
    expect(context).toMatchObject({ columns: expect.any(Array) });
  });

  // A block is a relation, not text, so search_issues cannot find it.
  it('blocked lists the issues an open issue is blocking, not those of a closed one', async () => {
    const { asOwner } = await setup();
    const view = await asOwner.projects({ projectKey: 'MKT' }).get();
    const columns = view.data?.columns ?? [];
    const openId = columns.find((c) => c.stateType === 'backlog')?.id;
    const doneId = columns.find((c) => c.stateType === 'completed')?.id;
    if (openId === undefined || doneId === undefined) throw new Error('Missing columns');
    const tools = await toolsFor(asOwner, ['create_issue', 'link_issues']);
    const make = async (title: string, columnId: number) =>
      ((await run(tools, 'create_issue', { columnId, title })) as { id: number }).id;
    const openBlocker = await make('Open blocker', openId);
    const held = await make('Held up', openId);
    const doneBlocker = await make('Done blocker', doneId);
    const freed = await make('No longer held up', openId);
    await run(tools, 'link_issues', {
      issueId: held,
      targetIssueId: openBlocker,
      kind: 'blocked_by',
    });
    await run(tools, 'link_issues', { issueId: doneBlocker, targetIssueId: freed, kind: 'blocks' });

    const result = (await run(tools, 'list_issues', { blocked: 'true' })) as { title: string }[];

    expect(result.map((i) => i.title)).toEqual(['Held up']);
  });

  it('reads an optional field filled with an empty string as unset, and refuses a wrong value', async () => {
    const { asOwner } = await setup();
    const tools = await toolsFor(asOwner, ['create_issue']);
    const columnId = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns[0]!.id;
    await run(tools, 'create_issue', { columnId, title: 'Listed' });

    const listed = (await run(tools, 'list_issues', { sort: '', dir: '', columnId: '' })) as {
      title: string;
    }[];
    expect(listed.map((i) => i.title)).toEqual(['Listed']);
    expect(await run(tools, 'list_issues', { sort: 'title' })).toMatchObject({
      error: expect.anything(),
    });
  });
});

// A run works in one project, and its tools are bound to it: an object addressed by id
// that belongs to another project of the agent is refused, although the agent's bot
// is a member there. Without the bound, whoever may start a run in MKT could make the
// agent read and write OPS.
describe('internal agent route tools are bound to the run project', () => {
  beforeEach(async () => {
    await resetDb();
  });

  // An agent that works in MKT and OPS, its tools built for a run in MKT, and an issue
  // of each project.
  async function crossProject(tools: string[]) {
    const { owner, asOwner, teamId } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const issueIn = async (projectKey: string, title: string) => {
      const view = await asOwner.projects({ projectKey }).get();
      const issue = await asOwner
        .projects({ projectKey })
        .issues.post({ columnId: view.data!.columns[0]!.id, title });
      return issue.data!.id;
    };
    const mktIssue = await issueIn('MKT', 'Marketing plan');
    const opsIssue = await issueIn('OPS', 'Pager rota');
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Triage Bot',
      username: `triage-${++agentSeq}`,
      kind: 'internal',
      tools,
      projectIds: [await projectIdOf(asOwner, 'MKT'), await projectIdOf(asOwner, 'OPS')],
    });
    const project = await getProjectByRef('MKT', '');
    if (!project) throw new Error('Test project was not created');
    const agent = await getAgentById(created.data!.agent.id, teamId);
    if (!agent) throw new Error('Test agent was not found');
    const built = buildRouteTools([project], await getInternalAgentApiKey(agent), agent.tools, {
      initiator: null,
      runId: null,
    });
    return { owner, asOwner, tools: built, mktIssue, opsIssue };
  }

  const outside = { error: { error: 'Outside the projects this run works in' } };

  it('refuses reading an issue of another project', async () => {
    const { tools, mktIssue, opsIssue } = await crossProject([]);

    expect(await run(tools, 'get_issue', { issueId: opsIssue })).toEqual(outside);
    expect(await run(tools, 'list_issue_activity', { issueId: opsIssue })).toEqual(outside);
    expect(await run(tools, 'get_issue', { issueId: mktIssue })).toMatchObject({
      title: 'Marketing plan',
    });
  });

  it('refuses writing to an issue of another project', async () => {
    const { asOwner, tools, mktIssue, opsIssue } = await crossProject([
      'add_comment',
      'update_issue',
    ]);

    expect(await run(tools, 'add_comment', { issueId: opsIssue, body: 'From MKT' })).toEqual(
      outside,
    );
    expect(await run(tools, 'update_issue', { issueId: opsIssue, title: 'Renamed' })).toEqual(
      outside,
    );
    expect((await asOwner.issues({ issueId: opsIssue }).get()).data).toMatchObject({
      title: 'Pager rota',
    });
    expect(await run(tools, 'add_comment', { issueId: mktIssue, body: 'Here' })).toMatchObject({
      body: 'Here',
    });
  });

  it('refuses a checklist of an issue of another project', async () => {
    const { asOwner, tools, opsIssue } = await crossProject([
      'create_checklist_item',
      'create_checklist_items',
    ]);
    const checklist = await asOwner
      .issues({ issueId: opsIssue })
      .checklists.post({ title: 'Steps' });

    expect(
      await run(tools, 'create_checklist_item', { checklistId: checklist.data!.id, content: 'x' }),
    ).toEqual(outside);
    expect(
      await run(tools, 'create_checklist_items', {
        checklistId: checklist.data!.id,
        items: [{ content: 'Forbidden' }],
      }),
    ).toEqual(outside);
    const read = await asOwner.issues({ issueId: opsIssue }).get();
    expect(read.data!.checklists[0].items).toEqual([]);
  });

  it('refuses a cycle of another project', async () => {
    const { asOwner, tools } = await crossProject(['update_cycle']);
    const today = new Date().toISOString().slice(0, 10);
    const cycle = await asOwner
      .projects({ projectKey: 'OPS' })
      .cycles.post({ name: 'Sprint 1', startDate: today, endDate: today });

    expect(await run(tools, 'get_cycle', { cycleId: cycle.data!.id })).toEqual(outside);
    expect(await run(tools, 'update_cycle', { cycleId: cycle.data!.id, name: 'x' })).toEqual(
      outside,
    );
  });

  // An initiative led by the team of the run's project is one of that project's; one led
  // by another team is not.
  it("reaches its team's initiatives and refuses another team's", async () => {
    const { asOwner, owner, tools } = await crossProject(['update_initiative']);
    const own = await asOwner.projects({ projectKey: 'OPS' }).initiatives.post({ title: 'Uptime' });
    const design = (
      await asOwner.teams.post({ name: 'Design', slug: 'design', workspaceId: owner.workspaceId! })
    ).data!;
    await asOwner.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
    const other = await asOwner
      .projects({ projectKey: 'DES' })
      .initiatives.post({ title: 'Brand' });
    const notFound = { error: { error: 'Initiative not found' } };

    expect(await run(tools, 'get_initiative', { initiativeId: own.data!.id })).toMatchObject({
      title: 'Uptime',
    });
    expect(await run(tools, 'get_initiative', { initiativeId: other.data!.id })).toEqual(notFound);
    expect(
      await run(tools, 'update_initiative', { initiativeId: other.data!.id, title: 'x' }),
    ).toEqual(notFound);
  });

  it('refuses any request bound to another project, and ignores a malformed bound', async () => {
    const { owner, asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const view = await asOwner.projects({ projectKey: 'OPS' }).get();
    const issue = await asOwner
      .projects({ projectKey: 'OPS' })
      .issues.post({ columnId: view.data!.columns[0]!.id, title: 'Pager rota' });
    const issueId = issue.data!.id;
    const mkt = String(await projectIdOf(asOwner, 'MKT'));
    const ops = String(await projectIdOf(asOwner, 'OPS'));
    const read = (bound: string) =>
      authedApi(owner.cookie, { 'x-agent-project': bound }).issues({ issueId }).get();

    const refused = await read(mkt);
    expect(refused.status).toBe(403);
    expect(refused.error!.value).toMatchObject({ error: 'Outside the projects this run works in' });
    expect((await read(ops)).status).toBe(200);
    expect((await read(`${mkt},${ops}`)).status).toBe(200);
    expect((await read('MKT')).status).toBe(200);
  });

  it('lets a run in several projects name each of them, and no other project of the agent', async () => {
    const { asOwner, teamId } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    await createProject(asOwner, { key: 'SEC', name: 'Security' });
    const created = await createAgent(asOwner, 'MKT', {
      name: 'Scout',
      username: `scout-${++agentSeq}`,
      kind: 'internal',
      projectIds: await Promise.all(['MKT', 'OPS', 'SEC'].map((k) => projectIdOf(asOwner, k))),
    });
    const agent = await getAgentById(created.data!.agent.id, teamId);
    if (!agent) throw new Error('Test agent was not found');
    const projects = await Promise.all(['MKT', 'OPS'].map((k) => getProjectByRef(k, '')));
    const tools = buildRouteTools(
      projects.map((project) => project!),
      await getInternalAgentApiKey(agent),
      agent.tools,
      { initiator: null, runId: null },
    );

    expect(await run(tools, 'get_project', { projectKey: 'OPS' })).toMatchObject({
      project: { key: 'OPS' },
    });
    expect(await run(tools, 'get_project', { projectKey: 'SEC' })).toEqual(outside);
    const listed = buildNamedRouteTools(
      projects.map((project) => project!),
      await getInternalAgentApiKey(agent),
      new Set(['list_projects']),
      { initiator: null, runId: null },
    );
    const keys = ((await run(listed, 'list_projects')) as { key: string }[]).map((p) => p.key);
    expect(keys.sort()).toEqual(['MKT', 'OPS']);
    // A dot segment would move the call to a route outside the projects path.
    for (const projectKey of ['..', '.']) {
      expect(await run(tools, 'list_cycles', { projectKey })).toEqual({
        error: { error: 'Invalid projectKey' },
      });
    }
  });

  it('leaves a person reading the same issue alone', async () => {
    const { asOwner, opsIssue } = await crossProject([]);

    expect((await asOwner.issues({ issueId: opsIssue }).get()).status).toBe(200);
  });
});
