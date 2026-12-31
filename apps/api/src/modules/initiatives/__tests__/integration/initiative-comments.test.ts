import { beforeEach, describe, expect, it } from 'bun:test';
import { agentRun, db } from '@repo/db';
import { eq } from 'drizzle-orm';
import { apiKeyApi, authedApi, createProject, ownWorkspaceId, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { createAgent, projectIdOf } from '#tests/helpers/agents';

// An initiative has comments of its own: anyone who sees it and edits initiatives somewhere
// writes them. A mention in one reaches the members and agents of the initiative's projects;
// a named agent gets a run on the initiative. Its watchers hear about a new comment in
// Discussions; the mentioned get an Inbox notification. agent_run is read through the db: a
// queued run has no route of its own.

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const initiative = (
    await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Launch' })
  ).data!;
  return { owner, asOwner, initiative, workspaceId: await ownWorkspaceId(asOwner) };
}

const comments = (api: Api, initiativeId: number) => api.initiatives({ initiativeId }).comments;

describe('initiative comments', () => {
  beforeEach(resetDb);

  it('adds a comment and shows it in the discussion', async () => {
    const { asOwner, owner, initiative } = await setup();
    const created = await comments(asOwner, initiative.id).post({ body: 'Kickoff on Monday' });
    expect(created.status).toBe(201);
    expect(created.data).toMatchObject({
      initiativeId: initiative.id,
      replyToId: null,
      actorUserId: owner.userId,
      body: 'Kickoff on Monday',
      reactions: [],
    });
    const messages = await asOwner
      .discussions({ kind: 'initiative' })({ id: initiative.id })
      .messages.get({ query: {} });
    expect(messages.data!.items[0]).toMatchObject({
      type: 'comment',
      commentId: created.data!.id,
      body: 'Kickoff on Monday',
    });
  });

  it('rejects an empty body', async () => {
    const { asOwner, initiative } = await setup();
    expect((await comments(asOwner, initiative.id).post({ body: '' })).status).toBe(400);
  });

  it('answers 404 for an initiative that does not exist', async () => {
    const { asOwner, initiative } = await setup();
    expect((await comments(asOwner, initiative.id + 1000).post({ body: 'Hi' })).status).toBe(404);
  });

  it('refuses a reader who edits initiatives nowhere', async () => {
    const { asOwner, initiative } = await setup();
    const role = await createRole(asOwner, 'MKT', {
      name: 'Reader',
      permissions: { initiatives: { read: true }, work_items: { read: true } },
    });
    const reader = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
    expect((await comments(reader.api, initiative.id).post({ body: 'Hi' })).status).toBe(403);
    const header = await reader.api
      .discussions({ kind: 'initiative' })({ id: initiative.id })
      .get();
    expect(header.data!.canComment).toBe(false);
  });

  it('refuses a reply to a comment of another initiative', async () => {
    const { asOwner, initiative } = await setup();
    const other = (
      await asOwner.projects({ projectKey: 'MKT' }).initiatives.post({ title: 'Other' })
    ).data!;
    const parent = (await comments(asOwner, other.id).post({ body: 'Elsewhere' })).data!;
    const reply = await comments(asOwner, initiative.id).post({
      body: 'Answer',
      replyToId: parent.id,
    });
    expect(reply.status).toBe(400);
    const own = (await comments(asOwner, initiative.id).post({ body: 'Here' })).data!;
    const answer = await comments(asOwner, initiative.id).post({ body: 'Yes', replyToId: own.id });
    expect(answer.status).toBe(201);
    expect(answer.data!.replyToId).toBe(own.id);
  });

  it('notifies a mentioned member in the Inbox and the watchers in Discussions', async () => {
    const { asOwner, initiative, workspaceId } = await setup();
    const member = await joinProject(asOwner, 'MKT', { name: 'Member' });
    const watcher = await joinProject(asOwner, 'MKT', { name: 'Watcher' });
    // A comment subscribes its author.
    await comments(watcher.api, initiative.id).post({ body: 'Following this' });

    await comments(asOwner, initiative.id).post({ body: `@${member.username} can you own it?` });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      type: 'mentioned',
      initiativeId: initiative.id,
      initiativeTitle: 'Launch',
      projectId: null,
    });
    expect((await watcher.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);
    const list = (await watcher.api.workspaces({ workspaceId }).discussions.get({ query: {} }))
      .data!.items;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'initiative', id: initiative.id, unread: 1 });
    expect(list[0].lastMessage.body).toBe(`@${member.username} can you own it?`);
  });

  it('lets only the author edit a comment, and the author or an editor delete it', async () => {
    const { asOwner, initiative } = await setup();
    const member = await joinProject(asOwner, 'MKT');
    const own = (await comments(member.api, initiative.id).post({ body: 'Draft' })).data!;

    const byOther = await asOwner['initiative-comments']({ commentId: own.id }).patch({
      body: 'Changed',
    });
    expect(byOther.status).toBe(403);
    const byAuthor = await member.api['initiative-comments']({ commentId: own.id }).patch({
      body: 'Final',
    });
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.data!.body).toBe('Final');
    expect(byAuthor.data!.editedAt).not.toBeNull();

    const ownerComment = (await comments(asOwner, initiative.id).post({ body: 'Mine' })).data!;
    const role = await createRole(asOwner, 'MKT', {
      name: 'Commenter',
      permissions: {
        initiatives: { read: true, create: true, edit: true },
        work_items: { read: true },
      },
    });
    await asOwner
      .projects({ projectKey: 'MKT' })
      .members({ userId: member.userId })
      .patch({ role: 'member', roleId: role.data!.id });
    expect(
      (await member.api['initiative-comments']({ commentId: ownerComment.id }).delete()).status,
    ).toBe(204);
    expect((await asOwner['initiative-comments']({ commentId: own.id }).delete()).status).toBe(204);
  });

  it('adds and removes a reaction', async () => {
    const { asOwner, owner, initiative } = await setup();
    const comment = (await comments(asOwner, initiative.id).post({ body: 'Ship it' })).data!;
    const entry = asOwner['initiative-comments']({ commentId: comment.id });
    expect((await entry.reactions.post({ emoji: '👍' })).status).toBe(201);
    expect((await entry.reactions.post({ emoji: '👍' })).status).toBe(201);
    const messages = await asOwner
      .discussions({ kind: 'initiative' })({ id: initiative.id })
      .messages.get({ query: {} });
    expect(messages.data!.items[0].reactions).toMatchObject([
      { emoji: '👍', users: [{ id: owner.userId }] },
    ]);
    // The feed agents read carries them too.
    const feed = await asOwner.initiatives({ initiativeId: initiative.id }).feed.get({ query: {} });
    expect(feed.data!.items.find((item) => item.id === comment.id)?.reactions).toMatchObject([
      { emoji: '👍', users: [{ id: owner.userId }] },
    ]);
    // The Progress tab asks for changes only.
    const changes = await asOwner
      .initiatives({ initiativeId: initiative.id })
      .feed.get({ query: { changes: 'true' } });
    expect(changes.data!.items.length).toBeGreaterThan(0);
    expect(changes.data!.items.some((item) => item.kind === 'comment')).toBe(false);
    expect((await entry.reactions({ emoji: '👍' }).delete()).status).toBe(204);
  });

  it("tells the author once about a member's reactions, and nobody about their own", async () => {
    const { asOwner, initiative } = await setup();
    const comment = (await comments(asOwner, initiative.id).post({ body: 'Ship it' })).data!;
    await asOwner['initiative-comments']({ commentId: comment.id }).reactions.post({ emoji: '🎉' });
    const member = await joinProject(asOwner, 'MKT');
    const entry = member.api['initiative-comments']({ commentId: comment.id });
    await entry.reactions.post({ emoji: '👍' });
    await entry.reactions.post({ emoji: '🚀' });
    const inbox = (await asOwner.notifications.get({ query: {} })).data!.items;
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      type: 'reacted',
      reactionEmoji: '👍',
      actorUserId: member.userId,
      initiativeId: initiative.id,
      initiativeTitle: 'Launch',
    });
  });

  it('queues a run on the initiative for a mentioned agent', async () => {
    const { asOwner, initiative } = await setup();
    const agent = (
      await createAgent(asOwner, 'MKT', { name: 'Planner', username: 'planner', kind: 'internal' })
    ).data!.agent;
    const comment = (
      await comments(asOwner, initiative.id).post({ body: '@planner draft the milestones' })
    ).data!;
    const runs = await db.select().from(agentRun).where(eq(agentRun.initiativeId, initiative.id));
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      agentId: agent.id,
      projectId: await projectIdOf(asOwner, 'MKT'),
      issueId: null,
      sourceActivityId: comment.id,
    });
  });

  it('starts no run for a comment an agent wrote', async () => {
    const { asOwner, initiative } = await setup();
    const planner = (
      await createAgent(asOwner, 'MKT', { name: 'Planner', username: 'planner', kind: 'internal' })
    ).data!.agent;
    const relay = await createAgent(asOwner, 'MKT', {
      name: 'Relay',
      username: 'relay',
      kind: 'external',
    });
    const asRelay = apiKeyApi(relay.data!.apiKey!);

    expect(
      (await comments(asRelay, initiative.id).post({ body: '@planner draft the milestones' }))
        .status,
    ).toBe(201);
    expect(await db.select().from(agentRun).where(eq(agentRun.agentId, planner.id))).toHaveLength(
      0,
    );
  });

  it('starts no agent in a project where the commenter does not edit initiatives', async () => {
    const { asOwner, initiative } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const ops = (
      await createAgent(asOwner, 'OPS', { name: 'Ops Bot', username: 'opsbot', kind: 'internal' })
    ).data!.agent;
    const member = await joinProject(asOwner, 'MKT');

    expect(
      (await comments(member.api, initiative.id).post({ body: '@opsbot clean up OPS' })).status,
    ).toBe(201);
    expect(await db.select().from(agentRun).where(eq(agentRun.agentId, ops.id))).toHaveLength(0);
    const offered = await member.api
      .initiatives({ initiativeId: initiative.id })
      ['mention-candidates'].get();
    expect(offered.data!.some((candidate) => candidate.userId === ops.userId)).toBe(false);

    // A role in OPS that only reads initiatives starts nothing there either.
    const viewer = (
      await createRole(asOwner, 'OPS', {
        name: 'Viewer',
        permissions: { work_items: { read: true }, initiatives: { read: true } },
      })
    ).data!;
    await asOwner
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: member.userId, role: 'member', roleId: viewer.id });
    await comments(member.api, initiative.id).post({ body: '@opsbot clean up OPS' });
    expect(await db.select().from(agentRun).where(eq(agentRun.agentId, ops.id))).toHaveLength(0);

    await comments(asOwner, initiative.id).post({ body: '@opsbot clean up OPS' });
    expect(await db.select().from(agentRun).where(eq(agentRun.agentId, ops.id))).toHaveLength(1);
  });
});
