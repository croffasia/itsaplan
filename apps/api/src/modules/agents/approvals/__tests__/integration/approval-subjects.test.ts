import { beforeEach, describe, expect, it } from 'bun:test';
import { createAgent, setAgentProjectRole } from '#tests/helpers/agents';
import { apiKeyApi, app, authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { routeTools } from '#mcp/generate';
import { ACTION_RULES, routeEffect, SIDE_ROUTES } from '../../rules';
import { SUBJECT_SOURCES } from '../../subject-sources';
import { addressed } from '../../subjects';

const projectKey = 'MKT';

// An agent that asks before each of `actions`, on a role that lets it take them.
async function setup(...actions: string[]) {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  const project = (await createProject(asOwner, { key: projectKey, name: 'Marketing' })).data!;
  const created = await createAgent(asOwner, projectKey, {
    name: 'Bot',
    username: 'bot',
    kind: 'external',
  });
  const { agent, apiKey } = created.data!;
  const full = { create: true, read: true, edit: true, delete: true };
  const role = await createRole(asOwner, projectKey, {
    name: 'Everything',
    permissions: Object.fromEntries(
      [
        'work_items',
        'documents',
        'note_boards',
        'labels',
        'states',
        'initiatives',
        'ai_agents',
        'members_invite',
      ].map((one) => [one, full]),
    ),
  });
  await setAgentProjectRole(asOwner, projectKey, agent.userId, role.data!.id);
  await asOwner.teams({ teamId: project.teamId })['approval-actions'].put({ actions, ask: true });
  const { columns } = (await asOwner.projects({ projectKey }).get()).data!;
  return { owner, asOwner, asAgent: apiKeyApi(apiKey!), columns, project, agent };
}

async function addIssue(api: Api, columnId: number, title: string, parentId?: number) {
  const made = await api.projects({ projectKey }).issues.post({ columnId, title, parentId });
  return made.data!.id;
}

// What the held call is shown as.
async function subjectOf(asOwner: Api, held: Promise<{ status: number }>) {
  expect((await held).status).toBe(403);
  const { data } = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
  expect(data!.items).toHaveLength(1);
  return data!.items[0].subject!;
}

describe('what a request is about', () => {
  beforeEach(resetDb);

  it('has a card for the object of every action of the app', () => {
    const plain = ['notifications', 'agent-runs'];
    const missing = routeTools(app)
      .filter((tool) => routeEffect(tool))
      .map((tool) => addressed(tool.path))
      .filter((one) => one?.argument && !plain.includes(one.place))
      .filter((one) => !SUBJECT_SOURCES[one!.place]);
    expect(missing).toEqual([]);
  });

  it('knows the routes that do an action past its tool', () => {
    const routes = app.routes.map(({ method, path }) => `${method} ${path}`);
    expect(Object.keys(SIDE_ROUTES).filter((route) => !routes.includes(route))).toEqual([]);
    const actions = routeTools(app).filter(routeEffect);
    expect(
      Object.values(SIDE_ROUTES).filter((action) => !actions.some(({ name }) => name === action)),
    ).toEqual([]);
  });

  it('maps upload-URL tools to existing approval actions', async () => {
    const actions = new Set(
      routeTools(app)
        .filter(routeEffect)
        .map(({ name }) => name),
    );
    for (const [alias, target] of Object.entries(ACTION_RULES)) {
      expect(actions.has(alias)).toBe(true);
      expect(actions.has(target)).toBe(true);
      expect(target in ACTION_RULES).toBe(false);
    }

    const { asOwner, asAgent, columns } = await setup('add_attachment');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    const subject = await subjectOf(
      asOwner,
      asAgent.issues({ issueId }).attachments['upload-url'].post({
        filename: 'shot.png',
        sha256: 'a'.repeat(64),
      }),
    );
    expect(subject).toMatchObject({
      kind: 'issue',
      effect: 'change',
      cards: [{ id: issueId, name: 'Fix login' }],
    });
  });

  it('shows an issue with what is deleted along with it', async () => {
    const { asOwner, asAgent, columns } = await setup('delete_issue');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    const child = await addIssue(asOwner, columns[0].id, 'Child', issueId);
    await addIssue(asOwner, columns[0].id, 'Grandchild', child);
    await asOwner.issues({ issueId }).comments.post({ body: 'Look at this' });

    const subject = await subjectOf(
      asOwner,
      asAgent.issues({ issueId }).delete(undefined, { query: { subtasks: 'cascade' } }),
    );
    expect(subject).toMatchObject({
      kind: 'issue',
      effect: 'delete',
      total: 1,
      covers: expect.arrayContaining(['issueId', 'subtasks']),
      cards: [
        {
          id: issueId,
          key: 'MKT-1',
          name: 'Fix login',
          state: { name: columns[0].name },
          contents: [
            { of: 'subtasks', count: 2 },
            { of: 'comments', count: 1 },
          ],
          subtasks: [{ id: child, key: 'MKT-2', name: 'Child', state: { name: columns[0].name } }],
        },
      ],
    });
  });

  it('keeps the subtasks that lose only their parent', async () => {
    const { asOwner, asAgent, columns } = await setup('delete_issue');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    await addIssue(asOwner, columns[0].id, 'Child', issueId);
    const subject = await subjectOf(
      asOwner,
      asAgent.issues({ issueId }).delete(undefined, { query: { subtasks: 'detach' } }),
    );
    expect(subject.cards[0].contents).toEqual([{ of: 'subtasks', count: 1, stays: true }]);
    expect(subject.cards[0].subtasks!.map(({ name }) => name)).toEqual(['Child']);
  });

  it('keeps what a change replaces, and leaves out what stays the same', async () => {
    const { asOwner, asAgent, columns } = await setup('update_issue');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    const subject = await subjectOf(
      asOwner,
      asAgent
        .issues({ issueId })
        .patch({ title: 'Fix login', columnId: columns[1].id, priority: 'high' }),
    );
    expect(subject).toMatchObject({
      effect: 'change',
      before: { columnId: columns[0].id, priority: null },
      beforeRefs: { columnId: columns[0].name },
    });
    expect(subject.covers).toContain('title');
    expect(subject.before).not.toHaveProperty('title');
  });

  it('tells of a label a change takes away', async () => {
    const { asOwner, asAgent, columns } = await setup('update_issue');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    const labels: number[] = [];
    for (const name of ['Bug', 'Web']) {
      const made = await asOwner.projects({ projectKey }).labels.post({ name, color: '#ff0000' });
      labels.push(made.data!.id);
    }
    await asOwner.issues({ issueId }).patch({ labelIds: labels });
    const subject = await subjectOf(
      asOwner,
      asAgent.issues({ issueId }).patch({ labelIds: [labels[0], labels[0]] }),
    );
    expect(subject.before).toHaveProperty('labelIds');
    expect(subject.covers).not.toContain('labelIds');
  });

  it('asks nobody about an issue whose subtasks the agent has not chosen for', async () => {
    const { asOwner, asAgent, columns } = await setup('delete_issue', 'bulk_archive_issues');
    const issueId = await addIssue(asOwner, columns[0].id, 'Parent');
    await addIssue(asOwner, columns[0].id, 'Child', issueId);
    const refused = await asAgent.issues({ issueId }).delete();
    expect(refused.status as number).toBe(409);
    expect(refused.error!.value).toMatchObject({
      error: expect.stringContaining('Choose what happens to the subtasks'),
    });
    const bulk = asAgent.projects({ projectKey }).issues.bulk;
    expect((await bulk.archive.post({ ids: [issueId] })).status as number).toBe(409);
    expect((await asOwner['agent-approvals'].get({ query: {} })).data!.items).toEqual([]);
  });

  it('shows the first five of many issues, and names the rest', async () => {
    const { asOwner, asAgent, columns } = await setup('bulk_archive_issues');
    const issueIds: number[] = [];
    for (let at = 1; at <= 6; at++) {
      issueIds.push(await addIssue(asOwner, columns[0].id, `Issue ${at}`));
    }
    const child = await addIssue(asOwner, columns[0].id, 'Child', issueIds[5]);
    await addIssue(asOwner, columns[0].id, 'Grandchild', child);
    const subject = await subjectOf(
      asOwner,
      asAgent
        .projects({ projectKey })
        .issues.bulk.archive.post({ ids: issueIds, subtasks: 'cascade' }),
    );
    expect(subject).toMatchObject({
      kind: 'issue',
      effect: 'archive',
      total: 6,
      others: ['MKT-6 Issue 6'],
      contents: [{ of: 'subtasks', count: 2 }],
    });
    expect(subject.cards.map(({ name }) => name)).toEqual([1, 2, 3, 4, 5].map((n) => `Issue ${n}`));
  });

  it('draws the notes of a canvas', async () => {
    const { asOwner, asAgent } = await setup('delete_note_board');
    const boards = asOwner.projects({ projectKey })['note-boards'];
    const node = {
      id: 'a',
      type: 'sticker',
      position: { x: 10.4, y: 20 },
      width: 300,
      height: 200,
    };
    const board = await boards.post({
      name: 'Ideas',
      canvas: { nodes: [{ ...node, data: { title: '', body: '', color: '#A6D3F5' } }], edges: [] },
    });
    const boardId = board.data!.id;
    const subject = await subjectOf(
      asOwner,
      asAgent.projects({ projectKey })['note-boards']({ boardId }).delete(),
    );
    expect(subject).toMatchObject({
      kind: 'noteBoard',
      cards: [
        {
          id: boardId,
          name: 'Ideas',
          notes: [[10, 20, 300, 200, '#A6D3F5']],
          contents: [{ of: 'notes', count: 1 }],
        },
      ],
    });
    const listed = await asOwner['agent-approvals'].get({ query: { noteBoardId: boardId } });
    expect(listed.data!.items).toHaveLength(1);
    const other = await asOwner['agent-approvals'].get({ query: { noteBoardId: boardId + 1 } });
    expect(other.data!.items).toEqual([]);
  });

  it('tells what a call does to the notes of a canvas', async () => {
    const { asOwner, asAgent } = await setup('update_note_board');
    const note = (id: string, title: string, x = 0) => ({
      id,
      type: 'sticker',
      position: { x, y: 0 },
      data: { title, body: '', color: '#A6D3F5' },
    });
    const board = await asOwner.projects({ projectKey })['note-boards'].post({
      name: 'Ideas',
      canvas: {
        nodes: [note('a', 'Moved'), note('b', 'Old'), note('c', 'Gone')],
        edges: [
          { id: '1', source: 'a', target: 'b' },
          { id: '2', source: 'b', target: 'c' },
        ],
      },
    });
    const subject = await subjectOf(
      asOwner,
      asAgent
        .projects({ projectKey })
        ['note-boards']({ boardId: board.data!.id })
        .patch({
          canvas: {
            nodes: [note('a', 'Moved', 90), note('b', 'New'), note('d', 'More')],
            edges: [
              { id: '1', source: 'a', target: 'b' },
              { id: '3', source: 'b', target: 'd' },
            ],
          },
        }),
    );
    expect(subject.cards[0].noteChanges).toEqual([
      { kind: 'added', count: 1, texts: ['More'] },
      { kind: 'changed', count: 1, texts: ['New'] },
      { kind: 'removed', count: 1, texts: ['Gone'] },
      { kind: 'linked', count: 1, texts: [] },
      { kind: 'unlinked', count: 1, texts: [] },
    ]);
    // The canvas can be private from a person who reads the request, so its notes stay out.
    const [{ args }] = (await asOwner['agent-approvals'].get({ query: {} })).data!.items;
    expect(args).not.toHaveProperty('canvas');
  });

  it('tells that a long page is cut', async () => {
    const { asOwner, asAgent } = await setup('update_document');
    const content = 'word '.repeat(5000);
    const docs = asOwner.projects({ projectKey }).documents;
    const page = (await docs.post({ title: 'Long', content })).data!;
    const subject = await subjectOf(
      asOwner,
      asAgent
        .documents({ documentId: page.id })
        .patch({ content: page.content.slice(0, 20_000), version: page.version }),
    );
    expect(subject.covers).not.toContain('content');
    expect(subject.before).toHaveProperty('content');
  });

  it('names the team an initiative is taken from', async () => {
    const { asOwner, asAgent, project } = await setup('update_initiative');
    const made = await asOwner.projects({ projectKey }).initiatives.post({ title: 'Launch' });
    const subject = await subjectOf(
      asOwner,
      asAgent.initiatives({ initiativeId: made.data!.id }).patch({ teamId: null }),
    );
    expect(subject.covers).not.toContain('teamId');
    expect(subject).toMatchObject({
      before: { teamId: project.teamId },
      beforeRefs: { teamId: expect.any(String) },
    });
  });

  it('asks nobody to change an agent the caller does not see', async () => {
    const { asOwner, asAgent, project } = await setup('update_ai_agent');
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const other = await createAgent(asOwner, 'OPS', {
      name: 'Other',
      username: 'other',
      kind: 'internal',
      instructions: 'Secret',
    });
    const change = await asAgent
      .teams({ teamId: project.teamId })
      ['ai-agents']({ agentId: other.data!.agent.id })
      .patch({ instructions: 'x' });
    expect(change.status).toBe(404);
    const none = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
    expect(none.data!.items).toEqual([]);
  });

  it('shows no invite of another project', async () => {
    const { asOwner, asAgent } = await setup('delete_invite');
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const invite = await asOwner
      .projects({ projectKey: 'OPS' })
      .invites.post({ email: 'secret@example.com', role: 'member' });
    const inviteId = invite.data!.id;
    expect((await asAgent.projects({ projectKey }).invites({ inviteId }).delete()).status).toBe(
      403 as number,
    );
    const { data } = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
    expect(data!.items[0].subject).toBeNull();
  });

  it('shows a page, and lists the request on it', async () => {
    const { asOwner, asAgent } = await setup('archive_document');
    const docs = asOwner.projects({ projectKey }).documents;
    const page = (await docs.post({ title: 'Handbook', content: 'How we **work**' })).data!;
    const child = (await docs.post({ title: 'Onboarding', parentId: page.id })).data!;
    await docs.post({ title: 'First day', parentId: child.id });
    const subject = await subjectOf(
      asOwner,
      asAgent.documents({ documentId: page.id }).archive.post({ version: page.version }),
    );
    expect(subject).toMatchObject({
      kind: 'document',
      effect: 'archive',
      cards: [
        {
          name: 'Handbook',
          text: 'How we **work**',
          contents: [{ of: 'pages', count: 2 }],
        },
      ],
    });
    const listed = await asOwner['agent-approvals'].get({ query: { documentId: page.id } });
    expect(listed.data!.items).toHaveLength(1);
  });

  it('counts only the subpages an archive takes along', async () => {
    const { asOwner, asAgent } = await setup('archive_document');
    const docs = asOwner.projects({ projectKey }).documents;
    const page = (await docs.post({ title: 'Handbook' })).data!;
    await docs.post({ title: 'Onboarding', parentId: page.id });
    const old = (await docs.post({ title: 'Old', parentId: page.id })).data!;
    await asOwner.documents({ documentId: old.id }).archive.post({ version: old.version });
    const ann = await joinProject(asOwner, projectKey, { name: 'Ann' });
    const mine = await ann.api
      .projects({ projectKey })
      .documents.post({ title: 'Mine', parentId: page.id, isPrivate: true });
    expect(mine.status).toBe(201);

    const subject = await subjectOf(
      asOwner,
      asAgent.documents({ documentId: page.id }).archive.post({ version: page.version }),
    );
    expect(subject.cards[0].contents).toEqual([{ of: 'pages', count: 1 }]);
  });

  it('asks to delete a page only once it is archived', async () => {
    const { asOwner, asAgent } = await setup('delete_document');
    const docs = asAgent.projects({ projectKey }).documents;
    const page = (await docs.post({ title: 'Draft' })).data!;
    const document = asAgent.documents({ documentId: page.id });
    const refused = await document.delete({}, { query: { version: page.version } });
    expect(refused.status).toBe(409);
    expect(refused.error!.value).toEqual({ error: 'Archive this document before deleting it.' });
    const none = await asOwner['agent-approvals'].get({ query: { state: 'open' } });
    expect(none.data!.items).toEqual([]);

    const archived = (await document.archive.post({ version: page.version })).data!;
    const subject = await subjectOf(
      asOwner,
      document.delete({}, { query: { version: archived.version } }),
    );
    expect(subject).toMatchObject({ effect: 'delete', cards: [{ name: 'Draft' }] });
  });

  it('names a new object', async () => {
    const { asOwner, asAgent } = await setup('create_label');
    const subject = await subjectOf(
      asOwner,
      asAgent.projects({ projectKey }).labels.post({ name: 'Bug', color: '#ff0000' }),
    );
    expect(subject).toMatchObject({
      kind: 'label',
      effect: 'create',
      cards: [{ id: null, name: 'Bug', color: '#ff0000' }],
    });
  });

  it('shows a comment with its author and its work item', async () => {
    const { asOwner, asAgent, columns } = await setup('add_comment_reaction');
    const issueId = await addIssue(asOwner, columns[0].id, 'Fix login');
    const comment = await asOwner.issues({ issueId }).comments.post({ body: 'Look at this' });
    const subject = await subjectOf(
      asOwner,
      asAgent.comments({ commentId: comment.data!.id }).reactions.post({ emoji: '👍' }),
    );
    expect(subject).toMatchObject({
      kind: 'comment',
      cards: [{ name: 'Owner', text: 'Look at this', place: 'MKT-1 Fix login' }],
    });
  });
});
