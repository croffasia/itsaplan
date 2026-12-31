import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { db, projectDocumentRevision } from '@repo/db';
import { eq } from 'drizzle-orm';

// Discussions read the comments of the issues, Docs pages and initiatives a person follows as
// chats. The list holds the followed objects that have comments, unread then the latest first; what is
// unread is the 'commented' notifications of the object and the mentions in its comments.
// Opening a discussion reads them, and leaving it takes it off the list.

async function setup() {
  const u = await signUpTestUser({ name: 'Owner' });
  const owner = { ...u, api: authedApi(u.cookie) };
  await createProject(owner.api, { key: 'MKT', name: 'Marketing' });
  const columns = (await owner.api.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const member = await joinProject(owner.api, 'MKT', { name: 'Member' });
  return {
    owner,
    member,
    workspaceId: await ownWorkspaceId(owner.api),
    columnId: columns[0].id,
    doneColumnId: columns.find((c) => c.stateType === 'completed')!.id,
  };
}

const createIssue = async (api: Api, columnId: number, title = 'Task') =>
  (await api.projects({ projectKey: 'MKT' }).issues.post({ columnId, title })).data!;

const discussion = (api: Api, kind: 'issue' | 'document' | 'initiative', id: number) =>
  api.discussions({ kind })({ id });

const listOf = async (api: Api, workspaceId: number, query: Record<string, string> = {}) =>
  (await api.workspaces({ workspaceId }).discussions.get({ query })).data!;

const unreadOf = async (api: Api, workspaceId: number) =>
  (await api.workspaces({ workspaceId }).discussions.unread.get()).data!.unread;

describe('discussions', () => {
  beforeEach(resetDb);

  it('lists followed issues with comments, unread then the latest first, with what is unread', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const quiet = await createIssue(owner.api, columnId, 'Quiet');
    const first = await createIssue(owner.api, columnId, 'First');
    const second = await createIssue(owner.api, columnId, 'Second');
    await member.api.issues({ issueId: first.id }).comments.post({ body: 'One' });
    await member.api.issues({ issueId: second.id }).comments.post({ body: 'Two' });
    await member.api.issues({ issueId: second.id }).comments.post({ body: 'Three' });

    const list = await listOf(owner.api, workspaceId);
    expect(list.items.map((item) => item.id)).toEqual([second.id, first.id]);
    expect(list.items.some((item) => item.id === quiet.id)).toBe(false);
    expect(list.items[0]).toMatchObject({
      kind: 'issue',
      title: 'Second',
      key: second.identifier,
      stateType: 'backlog',
      unread: 2,
      lastMessage: { authorName: 'Member', agent: false, body: 'Three' },
    });
    expect(await unreadOf(owner.api, workspaceId)).toBe(2);

    expect((await discussion(owner.api, 'issue', second.id).read.post()).status).toBe(204);
    expect(await unreadOf(owner.api, workspaceId)).toBe(1);
    const read = (await listOf(owner.api, workspaceId)).items;
    expect(read.map((item) => [item.id, item.unread])).toEqual([
      [first.id, 1],
      [second.id, 0],
    ]);
  });

  it('leaves a reply unread when it arrives after the messages were fetched', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    const chat = discussion(owner.api, 'issue', issue.id);
    const comments = member.api.issues({ issueId: issue.id }).comments;
    await comments.post({ body: 'First' });
    const page = (await chat.messages.get({ query: { limit: 1 } })).data!;
    expect(page.readThrough!).toBeGreaterThan(0);
    await comments.post({ body: 'Later' });

    const read = (through: number) => chat.read.post({ through } as never);
    expect((await read(0)).status).toBe(400);
    expect((await read(page.readThrough!)).status).toBe(204);
    expect((await read(page.readThrough!)).status).toBe(204);
    expect((await listOf(owner.api, workspaceId)).items[0].unread).toBe(1);
    const latest = (await chat.messages.get({ query: { limit: 1 } })).data!;
    const older = (await chat.messages.get({ query: { cursor: latest.nextCursor! } })).data!;
    expect(older.readThrough).toBeNull();
    expect(latest.readThrough!).toBeGreaterThan(page.readThrough!);
    expect((await read(latest.readThrough!)).status).toBe(204);
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);
    expect((await chat.messages.get({ query: {} })).data!.readThrough).toBeNull();
  });

  it('pages the list and finds a discussion by title or key', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const first = await createIssue(owner.api, columnId, 'Pricing page');
    const second = await createIssue(owner.api, columnId, 'Launch post');
    await member.api.issues({ issueId: first.id }).comments.post({ body: 'One' });
    await member.api.issues({ issueId: second.id }).comments.post({ body: 'Two' });

    const page = await listOf(owner.api, workspaceId, { limit: '1' });
    expect(page.items.map((item) => item.id)).toEqual([second.id]);
    const next = await listOf(owner.api, workspaceId, { limit: '1', cursor: page.nextCursor! });
    expect(next.items.map((item) => item.id)).toEqual([first.id]);
    expect(next.nextCursor).toBeNull();

    // An unread discussion comes on the first page, however old its last comment.
    await discussion(owner.api, 'issue', second.id).read.post();
    const unreadFirst = await listOf(owner.api, workspaceId, { limit: '1' });
    expect(unreadFirst.items.map((item) => item.id)).toEqual([first.id]);
    const after = await listOf(owner.api, workspaceId, {
      limit: '1',
      cursor: unreadFirst.nextCursor!,
    });
    expect(after.items.map((item) => item.id)).toEqual([second.id]);
    expect(after.nextCursor).toBeNull();

    const byTitle = await listOf(owner.api, workspaceId, { search: 'pricing' });
    expect(byTitle.items.map((item) => item.id)).toEqual([first.id]);
    const byKey = await listOf(owner.api, workspaceId, { search: second.identifier });
    expect(byKey.items.map((item) => item.id)).toEqual([second.id]);
  });

  it('counts a mention in a comment as unread, and not one in the description', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    await owner.api
      .issues({ issueId: issue.id })
      .patch({ description: `@${member.username} see this` });
    expect(await unreadOf(member.api, workspaceId)).toBe(0);
    await owner.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} and this` });
    expect(await unreadOf(member.api, workspaceId)).toBe(1);
    // Reading the discussion leaves the mention in the description unread in the Inbox.
    await discussion(member.api, 'issue', issue.id).read.post();
    const inbox = (await member.api.notifications.get({ query: { includeRead: 'false' } })).data!;
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0].issueCommentId).toBeNull();
  });

  it('shows the comments of an issue with its main events, newest first', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    const entry = owner.api.issues({ issueId: issue.id });
    await entry.patch({ title: 'Renamed' });
    const comment = (await entry.comments.post({ body: 'Ready for review' })).data!;
    const reply = (await entry.comments.post({ body: 'Done', replyToId: comment.id } as never))
      .data!;
    await entry.patch({ columnId: doneColumnId });

    const messages = (await discussion(owner.api, 'issue', issue.id).messages.get({ query: {} }))
      .data!;
    expect(messages.items.map((m) => m.action ?? m.type)).toEqual([
      'status',
      'comment',
      'comment',
      'created',
    ]);
    expect(messages.items[1]).toMatchObject({
      commentId: reply.id,
      replyTo: { id: `a${comment.id}`, authorName: 'Owner', body: 'Ready for review' },
    });
    expect(messages.items[0].payload).toMatchObject({ to: { stateType: 'completed' } });

    const firstPage = (
      await discussion(owner.api, 'issue', issue.id).messages.get({ query: { limit: 2 } })
    ).data!;
    const secondPage = (
      await discussion(owner.api, 'issue', issue.id).messages.get({
        query: { limit: 2, cursor: firstPage.nextCursor! },
      })
    ).data!;
    expect([...firstPage.items, ...secondPage.items].map((m) => m.id)).toEqual(
      messages.items.map((m) => m.id),
    );
    expect(secondPage.nextCursor).toBeNull();
  });

  it('describes the issue in the header', async () => {
    const { owner, member, columnId } = await setup();
    const issue = (
      await owner.api.projects({ projectKey: 'MKT' }).issues.post({
        columnId,
        title: 'Header',
        description: '## Goal\n\nShip the **pricing** page',
        priority: 'high',
        assigneeUserId: member.userId,
        dueDate: '2027-01-15',
      })
    ).data!;
    const header = (await discussion(owner.api, 'issue', issue.id).get()).data!;
    expect(header).toMatchObject({
      kind: 'issue',
      title: 'Header',
      key: issue.identifier,
      priority: 'high',
      person: { id: member.userId, name: 'Member' },
      text: 'Goal Ship the pricing page',
      comments: 0,
      following: true,
      canComment: true,
      canAttach: true,
      archived: false,
    });
    // Eden Treaty revives the date string into a Date; assert the value.
    expect(new Date(header.date as unknown as string).toISOString()).toStartWith('2027-01-15');
    expect(header.state).toMatchObject({ stateType: 'backlog' });
    expect(header.participants.map((p) => p.id).sort()).toEqual(
      [owner.userId, member.userId].sort(),
    );
  });

  it('answers 403 to someone outside the project and 404 for a missing issue', async () => {
    const { owner, columnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    const outsider = authedApi((await signUpTestUser({ name: 'Outsider' })).cookie);
    expect((await discussion(outsider, 'issue', issue.id).get()).status).toBe(403);
    expect((await discussion(owner.api, 'issue', issue.id + 1000).get()).status).toBe(404);
  });

  it('takes a discussion off the list and reads it when it is left', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    await member.api.issues({ issueId: issue.id }).comments.post({ body: 'Hi' });
    expect(await unreadOf(owner.api, workspaceId)).toBe(1);

    const left = await discussion(owner.api, 'issue', issue.id).following.put({ following: false });
    expect(left.status).toBe(204);
    expect((await listOf(owner.api, workspaceId)).items).toHaveLength(0);
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);
    expect((await discussion(owner.api, 'issue', issue.id).get()).data!.following).toBe(false);

    await member.api.issues({ issueId: issue.id }).comments.post({ body: 'Again' });
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);
    await discussion(owner.api, 'issue', issue.id).following.put({ following: true });
    expect((await listOf(owner.api, workspaceId)).items).toHaveLength(1);
  });

  it('counts as unread only the discussions the list shows', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const issue = await createIssue(owner.api, columnId);
    const only = (await member.api.issues({ issueId: issue.id }).comments.post({ body: 'Hi' }))
      .data!;
    expect(await unreadOf(owner.api, workspaceId)).toBe(1);
    // The only comment is deleted, so the issue leaves the list.
    expect((await member.api.comments({ commentId: only.id }).delete()).status).toBe(204);
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);

    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Back' });
    expect(await unreadOf(member.api, workspaceId)).toBe(1);
    await owner.api.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();
    expect(await unreadOf(member.api, workspaceId)).toBe(0);
  });

  it('drops unread comments and mentions when deleted while older messages remain', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    const project = owner.api.projects({ projectKey: 'MKT' });
    const issue = await createIssue(owner.api, columnId);
    const page = (await project.documents.post({ title: 'Brief' })).data!;
    const initiative = (await project.initiatives.post({ title: 'Launch' })).data!;
    await owner.api.issues({ issueId: issue.id }).patch({ initiativeId: initiative.id });
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Start' });
    await owner.api.documents({ documentId: page.id }).comments.post({ body: 'Draft' });
    await owner.api.initiatives({ initiativeId: initiative.id }).comments.post({ body: 'Plan' });

    const reply = (await member.api.issues({ issueId: issue.id }).comments.post({ body: 'Hi' }))
      .data!;
    const comments = member.api.documents({ documentId: page.id }).comments;
    const note = (await comments.post({ body: 'Hello' })).data!;
    const mention = (
      await member.api.initiatives({ initiativeId: initiative.id }).comments.post({
        body: `@${owner.username} ready?`,
      })
    ).data!;
    expect(await unreadOf(owner.api, workspaceId)).toBe(3);

    expect((await member.api.comments({ commentId: reply.id }).delete()).status).toBe(204);
    expect((await comments({ commentId: note.id }).delete()).status).toBe(204);
    expect(
      (await member.api['initiative-comments']({ commentId: mention.id }).delete()).status,
    ).toBe(204);

    const list = await listOf(owner.api, workspaceId);
    expect(list.items.map((item) => item.unread)).toEqual([0, 0, 0]);
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);
  });

  it('reads a Docs page: comments notify its watchers, and edits show as events', async () => {
    const { owner, member, workspaceId } = await setup();
    const page = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        .documents.post({ title: 'Brief', content: 'First draft' })
    ).data!;
    const updated = (
      await member.api.documents({ documentId: page.id }).patch({
        version: page.version,
        content: 'Second draft',
      })
    ).data!;
    await owner.api.documents({ documentId: page.id }).lock.post({ version: updated.version });
    const comment = (
      await member.api.documents({ documentId: page.id }).comments.post({ body: 'Looks good' })
    ).data!;

    const list = await listOf(owner.api, workspaceId);
    expect(list.items).toHaveLength(1);
    expect(list.items[0]).toMatchObject({
      kind: 'document',
      id: page.id,
      title: 'Brief',
      projectRef: expect.stringContaining('MKT'),
      unread: 1,
      lastMessage: { authorName: 'Member', body: 'Looks good' },
    });
    expect((await owner.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);

    const messages = (await discussion(owner.api, 'document', page.id).messages.get({ query: {} }))
      .data!;
    expect(messages.items.map((m) => m.action ?? m.type)).toEqual(['comment', 'locked', 'edited']);
    expect(messages.items[0]).toMatchObject({ documentCommentId: comment.id, quote: null });
    expect(messages.items[2].author).toMatchObject({ id: member.userId });
    expect(messages.items[2].edit).toEqual({ from: page.version, to: updated.version, blocks: 1 });
    expect(messages.items[0].edit).toBeNull();
    await owner.api
      .documents({ documentId: page.id })
      .comments({ commentId: comment.id })
      .reactions.post({ emoji: '👍' });
    const reacted = (await discussion(owner.api, 'document', page.id).messages.get({ query: {} }))
      .data!;
    expect(reacted.items[0].reactions).toMatchObject([
      { emoji: '👍', users: [{ id: owner.userId }] },
    ]);

    const header = (await discussion(owner.api, 'document', page.id).get()).data!;
    // The page is locked: it takes comments, not new files.
    expect(header).toMatchObject({
      title: 'Brief',
      text: 'Second draft',
      comments: 1,
      following: true,
      canComment: true,
      canAttach: false,
    });
  });

  it('counts the open threads of a page on selected text and resolves them from the chat', async () => {
    const { owner, member } = await setup();
    const page = (
      await owner.api.projects({ projectKey: 'MKT' }).documents.post({
        title: 'Spec',
        content: 'Hello world',
        contentJson: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello world' }] }],
        },
      })
    ).data!;
    const comments = member.api.documents({ documentId: page.id }).comments;
    const thread = (
      await comments.post({ body: 'Why?', quote: 'Hello', from: 1, to: 6, version: page.version })
    ).data!;
    const whole = (await comments.post({ body: 'On the whole page' })).data!;
    const chat = discussion(owner.api, 'document', page.id);
    expect((await chat.get()).data!.openThreads).toBe(1);

    await comments({ commentId: thread.id }).patch({ resolved: true });
    await comments({ commentId: whole.id }).patch({ resolved: true });
    expect((await chat.get()).data!.openThreads).toBe(0);
    const messages = (await chat.messages.get({ query: {} })).data!.items;
    expect(messages.find((m) => m.documentCommentId === thread.id)).toMatchObject({
      quote: 'Hello',
      resolved: { byName: 'Member' },
    });
    // A thread on the whole page is a message of the chat, with nothing to resolve there.
    expect(messages.find((m) => m.documentCommentId === whole.id)).toMatchObject({
      quote: null,
      resolved: null,
    });

    await comments({ commentId: thread.id }).patch({ resolved: false });
    expect((await chat.get()).data!.openThreads).toBe(1);
  });

  it('sizes the first edit of a page created without text, and edits stored without editor JSON', async () => {
    const { owner, member } = await setup();
    const page = (
      await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Report' })
    ).data!;
    const filled = (
      await member.api
        .documents({ documentId: page.id })
        .patch({ version: page.version, content: 'First\n\nSecond' })
    ).data!;
    const editOf = async () =>
      (await discussion(owner.api, 'document', page.id).messages.get({ query: {} })).data!.items[0]
        .edit;
    const edit = { from: page.version, to: filled.version, blocks: 2 };
    expect(await editOf()).toEqual(edit);

    // The API stores the JSON of every version it writes now.
    await db
      .update(projectDocumentRevision)
      .set({ contentJson: null })
      .where(eq(projectDocumentRevision.documentId, page.id));
    expect(await editOf()).toEqual(edit);
  });

  it('follows a page for a mention an edit adds, and takes no comment once the project is archived', async () => {
    const { owner, member, workspaceId } = await setup();
    const page = (await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Plan' }))
      .data!;
    const comments = owner.api.documents({ documentId: page.id }).comments;
    const comment = (await comments.post({ body: 'Draft' })).data!;
    expect((await listOf(member.api, workspaceId)).items).toHaveLength(0);
    await comments({ commentId: comment.id }).patch({ body: `Draft, @${member.username}?` });
    expect((await listOf(member.api, workspaceId)).items.map((item) => item.id)).toEqual([page.id]);

    const project = (await owner.api.projects.get()).data!.find((p) => p.key === 'MKT')!;
    await owner.api
      .teams({ teamId: project.teamId })
      .projects({ projectId: project.id })
      .archive.post();
    expect((await discussion(owner.api, 'document', page.id).get()).data).toMatchObject({
      canComment: false,
      canAttach: false,
    });
  });

  it("closes a page's discussion while its project has Docs turned off", async () => {
    const { owner, member, workspaceId } = await setup();
    const page = (await owner.api.projects({ projectKey: 'MKT' }).documents.post({ title: 'Plan' }))
      .data!;
    await member.api.documents({ documentId: page.id }).comments.post({ body: 'Hi' });
    expect((await listOf(owner.api, workspaceId)).items).toHaveLength(1);

    await owner.api
      .projects({ projectKey: 'MKT' })
      .settings.patch({ features: { documents: false } });
    expect((await listOf(owner.api, workspaceId)).items).toHaveLength(0);
    expect(await unreadOf(owner.api, workspaceId)).toBe(0);
    expect((await discussion(owner.api, 'document', page.id).get()).status).toBe(403);
  });

  it('hides a private page from someone it is not shared with', async () => {
    const { owner, member } = await setup();
    const page = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        .documents.post({ title: 'Secret', isPrivate: true })
    ).data!;
    expect((await discussion(member.api, 'document', page.id).get()).status).toBe(404);
  });

  it("keeps a private page's past to its owner once the page is shared", async () => {
    const { owner, member } = await setup();
    const page = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        .documents.post({ title: 'Plan', content: 'Draft', isPrivate: true })
    ).data!;
    const edited = (
      await owner.api.documents({ documentId: page.id }).patch({
        version: page.version,
        content: 'Owner notes',
      })
    ).data!;
    await owner.api
      .documents({ documentId: page.id })
      .access.post({ version: edited.version, isPrivate: false });

    const read = async (api: typeof owner.api) =>
      (await discussion(api, 'document', page.id).messages.get({ query: {} })).data!.items.map(
        (m) => m.action ?? m.type,
      );
    expect(await read(member.api)).toEqual(['shared']);
    expect(await read(owner.api)).toEqual(['shared', 'edited']);
  });

  it("shows an initiative's comments with those of its issues and their moves", async () => {
    const { owner, member, workspaceId, columnId, doneColumnId } = await setup();
    const initiative = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const issue = await createIssue(owner.api, columnId);
    await owner.api.issues({ issueId: issue.id }).patch({ initiativeId: initiative.id });
    await owner.api.initiatives({ initiativeId: initiative.id }).comments.post({ body: 'Plan' });
    await member.api.issues({ issueId: issue.id }).comments.post({ body: 'Started' });
    await owner.api.issues({ issueId: issue.id }).patch({ title: 'Renamed' });
    await owner.api.issues({ issueId: issue.id }).patch({ columnId: doneColumnId });

    const messages = (
      await discussion(owner.api, 'initiative', initiative.id).messages.get({ query: {} })
    ).data!;
    expect(messages.items.map((m) => m.action ?? m.type)).toEqual([
      'status',
      'comment',
      'comment',
      'initiative',
    ]);
    expect(messages.items[1]).toMatchObject({
      body: 'Started',
      issue: { id: issue.id, identifier: issue.identifier },
    });
    expect(messages.items[2]).toMatchObject({ body: 'Plan', issue: null });
    const header = (await discussion(owner.api, 'initiative', initiative.id).get()).data!;
    expect(header.comments).toBe(2);

    const list = await listOf(owner.api, workspaceId);
    expect(list.items.map((item) => `${item.kind}:${item.id}`)).toEqual([
      `issue:${issue.id}`,
      `initiative:${initiative.id}`,
    ]);
    expect(list.items[1]).toMatchObject({ lastMessage: { body: 'Started' } });
  });

  it('lists a followed initiative whose only comments are on the issues its reader sees', async () => {
    const { owner, member, workspaceId, columnId } = await setup();
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    const opsColumn = (await owner.api.projects({ projectKey: 'OPS' }).get()).data!.columns[0]!.id;
    const initiative = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const hidden = (
      await owner.api.projects({ projectKey: 'OPS' }).issues.post({
        columnId: opsColumn,
        title: 'Hidden',
        initiativeId: initiative.id,
      })
    ).data!;
    await owner.api.issues({ issueId: hidden.id }).comments.post({ body: 'Secret' });
    for (const api of [owner.api, member.api]) {
      const res = await discussion(api, 'initiative', initiative.id).following.put({
        following: true,
      });
      expect(res.status).toBe(204);
    }
    const row = async (api: Api) =>
      (await listOf(api, workspaceId)).items.find((item) => item.kind === 'initiative');

    expect(await row(owner.api)).toMatchObject({
      id: initiative.id,
      lastMessage: { authorName: 'Owner', body: 'Secret' },
    });
    expect(await row(member.api)).toBeUndefined();

    const visible = await createIssue(owner.api, columnId, 'Visible');
    await owner.api.issues({ issueId: visible.id }).patch({ initiativeId: initiative.id });
    await owner.api.issues({ issueId: visible.id }).comments.post({ body: 'Started' });
    expect(await row(member.api)).toMatchObject({
      id: initiative.id,
      lastMessage: { body: 'Started' },
    });
    const header = (await discussion(member.api, 'initiative', initiative.id).get()).data!;
    expect(header.comments).toBe(1);
  });

  it("leaves the internal comments of an initiative's issues out for who does not read them", async () => {
    const { owner, workspaceId, columnId } = await setup();
    const role = await createRole(owner.api, 'MKT', {
      name: 'Client',
      permissions: { work_items: { read: true }, initiatives: { read: true } },
    });
    const client = await joinProject(owner.api, 'MKT', { roleId: role.data!.id, name: 'Client' });
    const initiative = (
      await owner.api.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
    ).data!;
    const task = await createIssue(owner.api, columnId);
    await owner.api.issues({ issueId: task.id }).patch({ initiativeId: initiative.id });
    for (const api of [owner.api, client.api]) {
      await discussion(api, 'initiative', initiative.id).following.put({ following: true });
    }
    const comments = owner.api.issues({ issueId: task.id }).comments;
    const row = async (api: Api) =>
      (await listOf(api, workspaceId)).items.find((item) => item.kind === 'initiative');

    await comments.post({ body: 'Secret', internal: true });
    expect(await row(client.api)).toBeUndefined();

    await comments.post({ body: 'Open' });
    await comments.post({ body: 'Later', internal: true });
    expect(await row(client.api)).toMatchObject({ lastMessage: { body: 'Open' } });
    expect(await row(owner.api)).toMatchObject({ lastMessage: { body: 'Later' } });
  });
});
