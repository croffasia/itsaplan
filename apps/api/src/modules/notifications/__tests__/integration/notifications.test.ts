import { describe, it, expect, beforeEach, afterEach } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { db, notificationDelivery } from '@repo/db';
import { asc, eq } from 'drizzle-orm';
import { authedApi, type Api, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { ownTeamSettings } from '#tests/helpers/notification-settings';
import { createRole } from '#tests/helpers/roles';
import { resetDb } from '#tests/helpers/db';
import { notifyIssueChange } from '../../service';

// Notifications are fanned out when an issue changes and read back through the
// session user's inbox. The actor is never notified about their own action, and
// only project members receive notifications. New members join through invites, so
// a second member is added by creating and accepting an invite.

interface Member {
  api: Api;
  userId: string;
  username: string;
  email: string;
}

async function setup() {
  const u = await signUpTestUser();
  const api = authedApi(u.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const view = await api.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  const done = columns.find((c) => c.stateType === 'completed') ?? columns[columns.length - 1];
  return {
    owner: { api, userId: u.userId, username: u.username, email: u.email },
    project: view.data!.project,
    columnId: columns[0].id,
    doneColumnId: done.id,
  };
}

async function addMember(owner: Member): Promise<Member> {
  const u = await signUpTestUser();
  const invite = await owner.api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: u.email, role: 'member' });
  const api = authedApi(u.cookie);
  await api.invites({ token: invite.data!.token }).accept.post();
  return { api, userId: u.userId, username: u.username, email: u.email };
}

function createIssue(client: Api, columnId: number, patch: Record<string, unknown> = {}) {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task', ...patch });
}

describe('notifications', () => {
  it('bulk read and delete keep notifications outside the active type filter', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const client = owner.api.issues({ issueId: issue.id });
    await client.comments.post({ body: 'Please review' } as never);
    await client.patch({ description: `@${member.username} review this` });
    await client.patch({ columnId: doneColumnId });

    const before = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(before.map((item) => item.type).sort()).toEqual([
      'assigned',
      'mentioned',
      'state_changed',
    ]);
    const read = await member.api.notifications['read-all'].post({
      types: ['state_changed'],
      includeSnoozed: false,
    });
    expect(read.status).toBe(200);
    expect(read.data!.count).toBe(1);
    const afterRead = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(afterRead.filter((item) => item.readAt != null).map((item) => item.type)).toEqual([
      'state_changed',
    ]);
    expect((await member.api.notifications['read-all'].post()).data!.count).toBe(2);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'read-completed', types: 'state_changed', includeSnoozed: 'false' },
    });
    expect(deleted.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(remaining.map((item) => item.type).sort()).toEqual(['assigned', 'mentioned']);
    expect(remaining.every((item) => item.readAt != null)).toBe(true);
  });

  it('completed deletes unread and read notifications, and leaves active issues alone', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const active = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId }))
      .data!;
    const completed = (
      await createIssue(owner.api, doneColumnId, { assigneeUserId: member.userId })
    ).data!;
    await owner.api
      .issues({ issueId: completed.id })
      .comments.post({ body: `@${member.username} Done` } as never);

    const before = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(before).toHaveLength(3);
    expect(
      before
        .filter((item) => item.issueId === completed.id)
        .map((item) => item.type)
        .sort(),
    ).toEqual(['assigned', 'mentioned']);
    expect(before.find((item) => item.issueId === active.id)!.type).toBe('assigned');
    expect(before.every((item) => item.readAt == null)).toBe(true);
    await member.api.notifications['read-all'].post({ types: ['mentioned'] });

    const assigned = await member.api.notifications.delete(undefined, {
      query: {
        scope: 'completed',
        types: 'assigned',
        includeRead: 'false',
        includeSnoozed: 'false',
      },
    });
    expect(assigned.data!.count).toBe(1);
    const afterAssigned = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(afterAssigned.map((item) => item.issueId!).sort((a, b) => a - b)).toEqual(
      [active.id, completed.id].sort((a, b) => a - b),
    );
    expect(afterAssigned.find((item) => item.issueId === completed.id)!.readAt).not.toBeNull();
    expect(afterAssigned.find((item) => item.issueId === active.id)!.readAt).toBeNull();

    const all = await member.api.notifications.delete(undefined, {
      query: { scope: 'completed', includeRead: 'false', includeSnoozed: 'false' },
    });
    expect(all.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(remaining).toHaveLength(1);
    expect(remaining[0].issueId).toBe(active.id);
    expect(remaining[0].readAt).toBeNull();
  });

  it('bulk actions respect actor and snooze filters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const other = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await other.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} Other actor` } as never);
    await owner.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} Owner actor` } as never);
    const items = (await member.api.notifications.get({ query: {} })).data!.items;
    const snoozed = items.find((item) => item.type === 'assigned')!;
    await member.api.notifications({ id: snoozed.id }).snooze.post({
      until: new Date(Date.now() + 86_400_000).toISOString(),
    });
    const read = await member.api.notifications['read-all'].post({
      from: owner.userId,
      includeSnoozed: false,
    });
    expect(read.data!.count).toBe(1);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', from: owner.userId, includeSnoozed: 'false' },
    });
    expect(deleted.data!.count).toBe(1);
    const remaining = (await member.api.notifications.get({ query: { includeSnoozed: 'true' } }))
      .data!.items;
    expect(remaining).toHaveLength(2);
    expect(remaining.every((item) => item.readAt == null)).toBe(true);
    expect(remaining.some((item) => item.id === snoozed.id)).toBe(true);
  });

  it('rejects an unknown bulk delete type without deleting notifications', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', types: 'unknown' },
    });
    expect(deleted.status).toBe(400);
    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(1);
  });

  beforeEach(async () => {
    await resetDb();
  });

  it('notifies a member mentioned in the description', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;

    await owner.api.issues({ issueId: issue.id }).patch({
      description: `@${member.username} please size this`,
    });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'mentioned',
      actorUserId: owner.userId,
      issueCommentId: null,
    });
  });

  it('notifies a member mentioned in a markdown custom field', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const field = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name: 'Notes', fieldType: 'markdown' })
    ).data!;
    const issue = (await createIssue(owner.api, columnId)).data!;

    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ value: `@${member.username} take the copy` });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
  });

  it('does not notify again for a mention the description already carried', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;
    const client = owner.api.issues({ issueId: issue.id });
    await client.patch({ description: `@${member.username} please size this` });

    await client.patch({ description: `@${member.username} please size this today` });

    const inbox = await member.api.notifications.get({ query: { types: 'mentioned' } });
    expect(inbox.data!.items).toHaveLength(1);
  });

  it('keeps inbox links, read flags and project counts with a moved issue tree', async () => {
    const { owner, columnId, project } = await setup();
    const member = await addMember(owner);
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
    const target = owner.api.projects({ projectKey: 'OPS' });
    await target.members.post({ userId: member.userId, role: 'member' });
    await target.issues.post({
      title: 'Existing',
      columnId: (await target.get()).data!.columns[0].id,
    });
    const assigned = { assigneeUserId: member.userId };
    const parent = (await createIssue(owner.api, columnId, assigned)).data!;
    const child = (await createIssue(owner.api, columnId, { ...assigned, parentId: parent.id }))
      .data!;
    const inbox = member.api.notifications;
    const before = (await inbox.get({ query: {} })).data!.items;
    const first = before.find((item) => item.issueId === parent.id)!;
    expect((await inbox({ id: first.id }).read.post({ read: true })).status).toBe(204);

    const moved = await owner.api.issues({ issueId: parent.id }).move.post({ projectId: ops.id });
    expect(moved.status).toBe(200);
    expect(moved.data!.sequenceNumber).not.toBe(parent.sequenceNumber);
    const subtask = (await owner.api.issues({ issueId: child.id }).get()).data!;
    // A notification prepared before the move can reach the insert afterwards.
    await notifyIssueChange({
      projectId: project.id,
      issueId: parent.id,
      actorUserId: owner.userId,
      assignedUserId: member.userId,
    });
    const items = (await inbox.get({ query: {} })).data!.items;
    expect(items.map((item) => item.issueId).sort()).toEqual([parent.id, child.id].sort());
    for (const item of items) {
      const issue = item.issueId === parent.id ? moved.data! : subtask;
      expect(item).toMatchObject({
        id: before.find((row) => row.issueId === issue.id)!.id,
        projectId: ops.id,
        projectKey: 'OPS',
        issueSeq: issue.sequenceNumber,
      });
      expect(item.readAt !== null).toBe(issue.id === parent.id);
    }
    const count = async (id: number) =>
      (await inbox.unread.get({ query: { projectId: String(id) } })).data!.unread;
    expect(await count(project.id)).toBe(0);
    expect(await count(ops.id)).toBe(1);
  });

  it('hides moved issue notifications for recipients who cannot read the destination', async () => {
    const { owner, columnId } = await setup();
    const left = await addMember(owner);
    const restricted = await addMember(owner);
    const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
    const role = await createRole(owner.api, 'OPS', { name: 'No issues', permissions: {} });
    const joined = await owner.api.projects({ projectKey: 'OPS' }).members.post({
      userId: restricted.userId,
      role: 'member',
      roleId: role.data!.id,
    });
    expect(joined.status).toBe(204);
    const task = (await createIssue(owner.api, columnId, { assigneeUserId: left.userId })).data!;
    const client = owner.api.issues({ issueId: task.id });
    await client.patch({ description: `@${restricted.username} review` });
    for (const recipient of [left, restricted]) {
      expect((await recipient.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);
    }

    expect((await client.move.post({ projectId: ops.id })).status).toBe(200);
    for (const recipient of [left, restricted]) {
      expect((await recipient.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);
      expect((await recipient.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
    }

    await owner.api
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: left.userId, role: 'member' });
    const restored = (await left.api.notifications.get({ query: {} })).data!.items;
    expect(restored).toHaveLength(1);
    expect(restored[0]).toMatchObject({ issueId: task.id, projectId: ops.id, readAt: null });
  });

  for (const rank of ['team manager', 'workspace admin']) {
    it(`keeps moved issue notifications readable through a ${rank} grant`, async () => {
      const { owner, columnId, project } = await setup();
      const member = await addMember(owner);
      const ops = (await createProject(owner.api, { key: 'OPS', name: 'Operations' })).data!;
      const role = await createRole(owner.api, 'OPS', { name: 'No issues', permissions: {} });
      const joined = await owner.api.projects({ projectKey: 'OPS' }).members.post({
        userId: member.userId,
        role: 'member',
        roleId: role.data!.id,
      });
      expect(joined.status).toBe(204);
      if (rank === 'team manager') {
        const team = owner.api.teams({ teamId: project.teamId });
        expect(
          (await team.members({ userId: member.userId }).patch({ role: 'manager' })).status,
        ).toBe(204);
      } else {
        const workspace = owner.api.workspaces({ workspaceId: await ownWorkspaceId(owner.api) });
        expect((await workspace.managers.post({ userId: member.userId })).status).toBe(201);
      }

      const task = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId }))
        .data!;
      const move = await owner.api.issues({ issueId: task.id }).move.post({ projectId: ops.id });
      expect(move.status).toBe(200);
      expect((await member.api.issues({ issueId: task.id }).get()).status).toBe(200);
      const inbox = member.api.notifications;
      expect((await inbox.get({ query: {} })).data!.items).toMatchObject([
        { issueId: task.id, projectId: ops.id },
      ]);
      expect((await inbox.unread.get({ query: {} })).data!.unread).toBe(1);
    });
  }

  it('notifies the new assignee, not the actor', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);

    await createIssue(owner.api, columnId, {
      title: 'Ship it',
      assigneeUserId: member.userId,
    });

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.status).toBe(200);
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'assigned',
      actorUserId: owner.userId,
      issueTitle: 'Ship it',
      projectKey: 'MKT',
      readAt: null,
    });

    // The actor is not notified about their own action.
    const ownerInbox = await owner.api.notifications.get({ query: {} });
    expect(ownerInbox.data!.items).toHaveLength(0);
  });

  it('notifies the member put into a member custom field', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const field = (
      await owner.api
        .projects({ projectKey: 'MKT' })
        ['custom-fields'].post({ name: 'Reviewer', fieldType: 'member', memberScope: 'humans' })
    ).data!;
    const issue = (await createIssue(owner.api, columnId, { title: 'Ship it' })).data!;

    await owner.api
      .issues({ issueId: issue.id })
      .fields({ fieldId: field.id })
      .put({ value: member.userId });

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'assigned',
      actorUserId: owner.userId,
      issueTitle: 'Ship it',
    });
  });

  it('tells watchers about a comment in Discussions, not in the Inbox', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);

    // Owner creates the issue assigned to member, which subscribes both: the owner
    // as its author, the member through the assignment.
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const issueId = issue.data!.id;

    // Member comments -> owner (a watcher) gets a 'commented' notification.
    await owner.api.issues({ issueId }).comments.post({ body: 'looking into it' } as never);
    await member.api.issues({ issueId }).comments.post({ body: 'done' });

    const ownerInbox = await owner.api.notifications.get({ query: {} });
    expect(ownerInbox.data!.items).toHaveLength(0);
    expect((await owner.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
    const workspaceId = await ownWorkspaceId(owner.api);
    expect(
      (await owner.api.workspaces({ workspaceId }).discussions.unread.get()).data!.unread,
    ).toBe(1);
  });

  it('keeps the notification of a deleted comment, pointing at the issue only', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const issue = (await createIssue(owner.api, columnId)).data!;
    const comment = (
      await owner.api
        .issues({ issueId: issue.id })
        .comments.post({ body: `@${member.username} look` })
    ).data!;

    await owner.api.comments({ commentId: comment.id }).delete();

    const inbox = await member.api.notifications.get({ query: {} });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'mentioned',
      issueId: issue.id,
      issueCommentId: null,
    });
  });

  it('links the email about a comment to the comment, and about a description to the issue', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await owner.api
      .workspaces({ workspaceId: await ownWorkspaceId(owner.api) })
      ['notification-settings'].put({
        smtp: {
          enabled: true,
          host: 'smtp.example.com',
          port: 587,
          encryption: 'none',
          username: 'mailer@example.com',
          password: 'secret',
          timeout: null,
        },
      });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    const issue = (await createIssue(owner.api, columnId)).data!;
    const client = owner.api.issues({ issueId: issue.id });
    const comment = (await client.comments.post({ body: `@${member.username} have a look` })).data!;
    await client.patch({ description: `@${member.username} size this` });

    // No route reads the outbox, and its rows are what the worker sends.
    const queued = await db
      .select({ payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .orderBy(asc(notificationDelivery.id));
    const issueLink = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    expect(queued.map((row) => row.payload.url)).toEqual([
      `${issueLink}#comment-${comment.id}`,
      issueLink,
    ]);
    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const actor = inbox[0]!.actorName;
    const [inComment, inIssue] = queued.map((row) => row.payload.text);
    expect(inComment).toStartWith(
      `${actor} mentioned you in a comment\n\n${issue.identifier} Task\n${project.name}\n\n@${member.username} have a look\n\n`,
    );
    expect(inIssue).toStartWith(
      `${actor} mentioned you in an issue\n\n${issue.identifier} Task\n${project.name}\n\nhttp`,
    );
  });

  it('names the due date of an assigned issue in the language of its reader', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await owner.api
      .workspaces({ workspaceId: await ownWorkspaceId(owner.api) })
      ['notification-settings'].put({
        smtp: {
          enabled: true,
          host: 'smtp.example.com',
          port: 587,
          encryption: 'none',
          username: 'mailer@example.com',
          password: 'secret',
          timeout: null,
        },
      });
    const events = { assigned: true, mentioned: false, commented: false, state_changed: false };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    const assign = (dueDate: string) =>
      createIssue(owner.api, columnId, { assigneeUserId: member.userId, dueDate });

    await assign(`${new Date().getUTCFullYear()}-12-30`);
    await member.api.account.preferences.patch({ locale: 'de' });
    await assign('2031-03-05');

    const queued = await db
      .select({ payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .orderBy(asc(notificationDelivery.id));
    expect(queued[0]!.payload.text).toContain('\nDue Dec 30\n\n');
    expect(queued[1]!.payload.text).toContain('\nFällig am 5. März 2031\n\n');
  });

  it('sends nothing about an issue to a member whose role does not read issues', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await ownTeamSettings(project.teamId, { resend: { enabled: true, apiKey: 're_test' } });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    const role = await createRole(owner.api, 'MKT', {
      name: 'Docs only',
      permissions: { docs: { read: true } },
    });
    await owner.api
      .projects({ projectKey: 'MKT' })
      .members({ userId: member.userId })
      .patch({ role: 'member', roleId: role.data!.id });
    const issue = (await createIssue(owner.api, columnId)).data!;

    await owner.api
      .issues({ issueId: issue.id })
      .comments.post({ body: `@${member.username} the numbers are in` });

    expect(await db.select().from(notificationDelivery)).toEqual([]);
  });

  it('emails through an SMTP server that needs no sign-in', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    const saved = await owner.api
      .workspaces({ workspaceId: await ownWorkspaceId(owner.api) })
      ['notification-settings'].put({
        smtp: {
          enabled: true,
          host: 'smtp.example.com',
          port: 25,
          encryption: 'none',
          username: '',
          timeout: null,
        },
        from: 'noreply@example.com',
      });
    expect(saved.status).toBe(200);
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const queued = await db
      .select({ channel: notificationDelivery.channel, recipient: notificationDelivery.recipient })
      .from(notificationDelivery);
    expect(queued).toEqual([{ channel: 'email', recipient: member.email }]);
  });

  it('sends each recipient the email in their language, with what god changed', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    await owner.api
      .workspaces({ workspaceId: await ownWorkspaceId(owner.api) })
      ['notification-settings'].put({
        smtp: {
          enabled: true,
          host: 'smtp.example.com',
          port: 587,
          encryption: 'none',
          username: 'mailer@example.com',
          password: 'secret',
          timeout: null,
        },
      });
    const events = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: events,
      telegramEvents: events,
    });
    await member.api.account.preferences.patch({ locale: 'ru' });
    await owner.api.god['email-templates'].put({
      edits: {
        stateChanged: {
          ru: {
            subject: 'Статус {ref}: {to}',
            body: '**{title}** {from} → {to}',
            button: 'Открыть',
          },
        },
      },
      layout: null,
    });
    const issue = (
      await createIssue(owner.api, columnId, {
        title: '<b>Loud</b> title',
        assigneeUserId: member.userId,
      })
    ).data!;
    await db.delete(notificationDelivery);

    await owner.api.issues({ issueId: issue.id }).patch({ columnId: doneColumnId });

    const [queued] = await db
      .select({ payload: notificationDelivery.payload })
      .from(notificationDelivery);
    expect(queued!.payload.subject).toStartWith(`Статус ${issue.identifier}:`);
    expect(queued!.payload.text).toContain('<b>Loud</b> title');
    expect(queued!.payload.html).toContain('&lt;b&gt;Loud&lt;/b&gt; title');
    expect(queued!.payload.html).toContain('class="button"');
  });

  it('a status change notification names the states it moved between', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    await owner.api.issues({ issueId: issue.data!.id }).patch({ columnId: doneColumnId });

    const view = await owner.api.projects({ projectKey: 'MKT' }).get();
    const names = new Map(view.data!.columns.map((c) => [c.id, c.name]));
    const inbox = await member.api.notifications.get({ query: { types: 'state_changed' } });
    expect(inbox.data!.items).toHaveLength(1);
    expect(inbox.data!.items[0]).toMatchObject({
      type: 'state_changed',
      fromState: names.get(columnId),
      toState: names.get(doneColumnId),
    });
  });

  it('unread count tracks reads', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const first = await member.api.notifications.unread.get({ query: {} });
    expect(first.data!.unread).toBe(1);

    const inbox = await member.api.notifications.get({ query: {} });
    const id = inbox.data!.items[0].id;
    const read = await member.api.notifications({ id }).read.post({ read: true } as never);
    expect(read.status).toBe(204);

    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);

    // includeRead=false hides the now-read notification.
    const unreadOnly = await member.api.notifications.get({ query: { includeRead: 'false' } });
    expect(unreadOnly.data!.items).toHaveLength(0);
  });

  it('deletes one notification of its reader and leaves the rest', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const [first, second] = (await member.api.notifications.get({ query: {} })).data!.items;
    const inbox = (id: number) => member.api.notifications({ id });

    expect((await owner.api.notifications({ id: first!.id }).delete()).status).toBe(404);
    expect((await inbox(first!.id).delete()).status).toBe(204);
    expect((await inbox(first!.id).delete()).status).toBe(404);
    expect((await member.api.notifications({ id: 'abc' }).delete()).status).toBe(400);

    const left = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(left.map((item) => item.id)).toEqual([second!.id]);
  });

  it('lists only the notifications of the given projects', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    const ops = (await owner.api.projects({ projectKey: 'OPS' }).get()).data!;
    await owner.api
      .projects({ projectKey: 'OPS' })
      .members.post({ userId: member.userId, role: 'member' });
    await owner.api.projects({ projectKey: 'OPS' }).issues.post({
      columnId: ops.columns[0].id,
      title: 'Ops task',
      assigneeUserId: member.userId,
    });

    const keys = async (projectIds: string) =>
      (await member.api.notifications.get({ query: { projectIds } })).data!.items.map(
        (n) => n.projectKey,
      );
    expect(await keys(`${project.id}`)).toEqual(['MKT']);
    expect(await keys(`${ops.project.id}`)).toEqual(['OPS']);
    expect((await keys(`${project.id},${ops.project.id}`)).sort()).toEqual(['MKT', 'OPS']);

    const onlyMkt = { projectIds: `${project.id}` };
    expect((await member.api.notifications.unread.get({ query: onlyMkt })).data!.unread).toBe(1);
    const read = await member.api.notifications['read-all'].post({ projectIds: [ops.project.id] });
    expect(read.data!.count).toBe(1);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);
    const deleted = await member.api.notifications.delete(undefined, {
      query: { scope: 'all', ...onlyMkt },
    });
    expect(deleted.data!.count).toBe(1);
    expect(await keys(`${project.id},${ops.project.id}`)).toEqual(['OPS']);
  });

  it('leaves out the notifications of an archived project', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(1);

    const archived = await owner.api
      .teams({ teamId: project.teamId })
      .projects({ projectId: project.id })
      .archive.post();
    expect(archived.status).toBe(200);

    expect((await member.api.notifications.get({ query: {} })).data!.items).toEqual([]);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
  });

  it('rejects a malformed project id list', async () => {
    const { owner } = await setup();
    const list = (projectIds: string) => owner.api.notifications.get({ query: { projectIds } });
    expect((await list('123456789')).status).toBe(200);
    expect((await list('')).data!.items).toEqual([]);
    for (const projectIds of ['0', '1,,2', 'a', '1234567890', ',']) {
      expect((await list(projectIds)).status).toBe(400);
      expect((await owner.api.notifications.unread.get({ query: { projectIds } })).status).toBe(
        400,
      );
    }
    for (const projectIds of [[], [0], [1.5]]) {
      expect((await owner.api.notifications['read-all'].post({ projectIds })).status).toBe(400);
    }
  });

  it('drops the notifications of a project the user was removed from', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(1);

    await owner.api.projects({ projectKey: 'MKT' }).members({ userId: member.userId }).delete();

    expect((await member.api.notifications.get({ query: {} })).data!.items).toHaveLength(0);
    expect((await member.api.notifications.unread.get({ query: {} })).data!.unread).toBe(0);
  });

  it("a member cannot read or mutate another user's notification", async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    const inbox = await member.api.notifications.get({ query: {} });
    const id = inbox.data!.items[0].id;

    // The owner does not own this notification: mutating it is a 404.
    const res = await owner.api.notifications({ id }).read.post({ read: true } as never);
    expect(res.status).toBe(404);
  });
});

// Push is the instance's, not the team's: it is on while the WEB_PUSH_* variables are
// set, and each member chooses its events per project like email and Telegram.
describe('push notifications', () => {
  const ENV = ['WEB_PUSH_VAPID_PUBLIC_KEY', 'WEB_PUSH_VAPID_PRIVATE_KEY', 'WEB_PUSH_SUBJECT'];
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
    request_received: false,
    request_assigned: false,
    request_decided: false,
  };
  let saved: (string | undefined)[];

  beforeEach(async () => {
    saved = ENV.map((name) => process.env[name]);
    await resetDb();
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY =
      'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw';
    process.env.WEB_PUSH_SUBJECT = 'mailto:ops@example.com';
  });

  afterEach(() => {
    ENV.forEach((name, i) => {
      if (saved[i] === undefined) delete process.env[name];
      else process.env[name] = saved[i];
    });
  });

  async function subscribeBrowser(member: Member): Promise<number> {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
      'deriveBits',
    ])) as CryptoKeyPair;
    const res = await member.api.push.subscriptions.post({
      endpoint: `https://example.com/push/${randomUUID()}`,
      keys: {
        p256dh: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString(
          'base64url',
        ),
        auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
      },
    });
    return res.data!.id;
  }

  function queuedPushes() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'push'))
      .orderBy(asc(notificationDelivery.id));
  }

  it('queues one push per browser for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    const browsers = [await subscribeBrowser(member), await subscribeBrowser(member)];
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true },
    });

    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    expect(inbox.map((n) => n.type)).toEqual(['assigned']);
    const assigned = inbox.find((n) => n.type === 'assigned');
    const queued = await queuedPushes();
    expect(queued.map((row) => Number(row.recipient)).sort()).toEqual(browsers.sort());
    for (const row of queued) {
      expect(row.payload).toEqual({
        title: `${assigned!.actorName} assigned an issue to you`,
        text: `${issue.identifier} Task`,
        url: `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`,
        tag: `inbox-${assigned!.id}`,
      });
    }
  });

  it('writes the push in the language of its reader', async () => {
    const { owner, columnId, doneColumnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true, state_changed: true },
    });

    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    await owner.api.issues({ issueId: issue.id }).patch({ columnId: doneColumnId });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const { actorName, fromState, toState } = inbox.find((n) => n.type === 'state_changed')!;
    expect((await queuedPushes()).map((row) => row.payload.title)).toEqual([
      `${actorName} vous a assigné un ticket`,
      `${actorName} a fait passer un ticket de ${fromState} à ${toState}`,
    ]);
  });

  it('queues no push for a browser that subscribed with keys the instance no longer has', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: { ...none, assigned: true },
    });
    // A new key pair: the push services refuse this instance's token for the browser above.
    process.env.WEB_PUSH_VAPID_PUBLIC_KEY =
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
    process.env.WEB_PUSH_VAPID_PRIVATE_KEY = 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94';
    const current = await subscribeBrowser(member);

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    expect((await queuedPushes()).map((row) => Number(row.recipient))).toEqual([current]);
  });

  it('queues no push while push is off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await subscribeBrowser(member);
    const all = { assigned: true, mentioned: true, commented: true, state_changed: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      pushEvents: all,
    });
    delete process.env.WEB_PUSH_SUBJECT;

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    expect(await queuedPushes()).toEqual([]);
  });

  it('keeps the stored push events when a write leaves them out', async () => {
    const { owner } = await setup();
    const member = await addMember(owner);
    const prefs = member.api.projects({ projectKey: 'MKT' })['notification-preferences'];
    await prefs.put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
      pushEvents: { ...none, mentioned: true },
    });

    const res = await prefs.put({ emailEvents: { ...none, assigned: true }, telegramEvents: none });

    expect(res.data).toEqual({
      emailEvents: { ...none, assigned: true },
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
      discordEvents: none,
      pushEvents: { ...none, mentioned: true },
    });
  });
});

// Slack goes through the app that serves the project's workspace; a member is reached at
// the Slack account they connected through it.
describe('slack notifications', () => {
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
    request_received: false,
    request_assigned: false,
    request_decided: false,
  };
  const realFetch = globalThis.fetch;
  let nonce = '';
  // The Slack account Slack confirms on the next connection.
  let slackUserId = '';

  beforeEach(async () => {
    await resetDb();
    const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://slack.com/api/auth.test') {
        return Response.json({ ok: true, bot_id: 'B1', team_id: 'T1', team: 'Acme' });
      }
      if (url === 'https://slack.com/api/openid.connect.token') {
        const claims = {
          aud: '1.2',
          nonce,
          'https://slack.com/user_id': slackUserId,
          'https://slack.com/team_id': 'T1',
        };
        return Response.json({ ok: true, id_token: `${part({})}.${part(claims)}.sig` });
      }
      return realFetch(input, init);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  // The instance app, and the member's account connected through it.
  async function connect(owner: Member, member: Member, slackUser: string) {
    slackUserId = slackUser;
    await owner.api.god['slack-settings'].put({
      enabled: true,
      botToken: 'xoxb-1',
      clientId: '1.2',
      clientSecret: 'secret',
    });
    const { accounts } = member.api.slack;
    const url = new URL((await accounts({ slackTeamId: 'T1' }).link.post()).data!.url);
    nonce = url.searchParams.get('nonce')!;
    const done = await accounts.complete.post({
      code: 'code',
      state: url.searchParams.get('state')!,
    });
    expect(done.status).toBe(204);
  }

  function queuedSlack() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'slack'))
      .orderBy(notificationDelivery.id);
  }

  it('queues a Slack message to the connected account for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, assigned: true },
    });

    const issue = (
      await createIssue(owner.api, columnId, {
        title: '<b>Loud</b> & co',
        assigneeUserId: member.userId,
      })
    ).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const actor = inbox.find((n) => n.type === 'assigned')!.actorName;
    const url = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    expect(await queuedSlack()).toEqual([
      {
        recipient: 'U-MEMBER',
        payload: {
          text: `📌 ${actor} assigned an issue to you\n${issue.identifier} <b>Loud</b> & co\n${project.name}`,
          mrkdwn: `📌 *${actor} assigned an issue to you*\n<${url}|${issue.identifier} &lt;b&gt;Loud&lt;/b&gt; &amp; co>\n${project.name}\n\n*<${url}|Open the issue →>*`,
          url,
        },
      },
    ]);
  });

  it('writes the message in the language of its reader', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, assigned: true },
    });

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const [sent] = await queuedSlack();
    expect(sent!.payload.text).toContain(' vous a assigné un ticket\n');
    expect(sent!.payload.mrkdwn).toContain(' vous a assigné un ticket*\n');
  });

  it('quotes the comment of a comment event, escaped and cut at 300 characters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, 'U-MEMBER');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: { ...none, commented: true },
    });
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const comments = owner.api.issues({ issueId: issue.id }).comments;
    await comments.post({ body: 'Started <now>\n& tested' });
    await comments.post({ body: 'a'.repeat(301) });

    const [short, long] = await queuedSlack();
    expect(short!.payload.mrkdwn).toContain('\n>Started &lt;now&gt;\n>&amp; tested\n\n*<');
    expect(short!.payload.text).toEndWith('\n\nStarted <now>\n& tested');
    expect(long!.payload.mrkdwn).toContain(`\n>${'a'.repeat(300)}…\n\n*<`);
  });

  it('queues nothing for a member with no connected account, or while the workspace has Slack off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, owner, 'U-OWNER');
    const all = { ...none, assigned: true };
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      slackEvents: all,
    });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedSlack()).toEqual([]);

    await connect(owner, member, 'U-MEMBER');
    const workspaceId = (await owner.api.workspaces.get()).data!.find(
      (w) => w.role === 'owner',
    )!.id;
    await owner.api
      .workspaces({ workspaceId })
      ['slack-settings'].put({ enabled: false, own: false });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedSlack()).toEqual([]);
  });
});

// Discord goes through the application that serves the project's workspace; a member is
// reached at the Discord account they connected.
describe('discord notifications', () => {
  const none = {
    assigned: false,
    mentioned: false,
    commented: false,
    state_changed: false,
    reacted: false,
    request_received: false,
    request_assigned: false,
    request_decided: false,
  };
  const realFetch = globalThis.fetch;
  // The Discord account Discord confirms on the next connection.
  let discordUserId = '';

  beforeEach(async () => {
    await resetDb();
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://discord.com/api/v10/applications/@me') {
        return Response.json({ id: '111', name: 'Acme Bot' });
      }
      if (url === 'https://discord.com/api/v10/oauth2/token') {
        return Response.json({ access_token: 'at', token_type: 'Bearer' });
      }
      if (url === 'https://discord.com/api/v10/users/@me') {
        return Response.json({ id: discordUserId, username: 'member' });
      }
      return realFetch(input, init);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  // The instance application, and the member's account connected through it.
  async function connect(owner: Member, member: Member, discordUser: string) {
    discordUserId = discordUser;
    await owner.api.god['discord-settings'].put({
      enabled: true,
      botToken: 'bot-1',
      clientSecret: 'secret',
    });
    const { account } = member.api.discord;
    const url = new URL((await account.link.post()).data!.url);
    const done = await account.complete.post({
      code: 'code',
      state: url.searchParams.get('state')!,
    });
    expect(done.status).toBe(204);
  }

  function queuedDiscord() {
    return db
      .select({ recipient: notificationDelivery.recipient, payload: notificationDelivery.payload })
      .from(notificationDelivery)
      .where(eq(notificationDelivery.channel, 'discord'))
      .orderBy(notificationDelivery.id);
  }

  it('queues a Discord message to the connected account for the events the member turned on', async () => {
    const { owner, project, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });

    const issue = (
      await createIssue(owner.api, columnId, {
        title: '**Loud** <@1> [x](y)',
        assigneeUserId: member.userId,
      })
    ).data!;
    await owner.api.issues({ issueId: issue.id }).comments.post({ body: 'Started on it' });

    const inbox = (await member.api.notifications.get({ query: {} })).data!.items;
    const actor = inbox.find((n) => n.type === 'assigned')!.actorName;
    const url = `${process.env.APP_URL}/${project.workspaceSlug}/${project.teamRef}/issue/${issue.identifier}`;
    const ref = issue.identifier.replace('-', '\\-');
    const text = `📌 **${actor} assigned an issue to you**\n[${ref} \\*\\*Loud\\*\\* \\<@1\\> \\[x\\]\\(y\\)](${url})\n${project.name}`;
    expect(await queuedDiscord()).toEqual([
      {
        recipient: '42',
        payload: {
          text: `📌 ${actor} assigned an issue to you\n${issue.identifier} **Loud** <@1> [x](y)\n${project.name}`,
          markdown: `${text}\n\n**[Open the issue →](${url})**`,
          button: { label: 'Open the issue', text },
          url,
        },
      },
    ]);
  });

  it('writes the message in the language of its reader', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.account.preferences.patch({ locale: 'fr' });
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });

    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });

    const [sent] = await queuedDiscord();
    expect(sent!.payload.text).toContain(' vous a assigné un ticket\n');
    expect(sent!.payload.markdown).toContain(' vous a assigné un ticket**\n');
  });

  it('quotes the comment of a comment event, escaped and cut at 300 characters', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, member, '42');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, commented: true },
    });
    const issue = (await createIssue(owner.api, columnId, { assigneeUserId: member.userId })).data!;
    const comments = owner.api.issues({ issueId: issue.id }).comments;
    await comments.post({ body: '- Started\n[tested] _now_' });
    await comments.post({ body: 'a'.repeat(301) });

    const [short, long] = await queuedDiscord();
    expect(short!.payload.button!.text).toEndWith('\n> \\- Started\n> \\[tested\\] now');
    expect(short!.payload.text).toEndWith('\n\n- Started\n[tested] now');
    expect(long!.payload.button!.text).toEndWith(`\n> ${'a'.repeat(300)}…`);
  });

  it('queues nothing for a member with no connected account, or while the workspace has Discord off', async () => {
    const { owner, columnId } = await setup();
    const member = await addMember(owner);
    await connect(owner, owner, '1');
    await member.api.projects({ projectKey: 'MKT' })['notification-preferences'].put({
      emailEvents: none,
      telegramEvents: none,
      discordEvents: { ...none, assigned: true },
    });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedDiscord()).toEqual([]);

    await connect(owner, member, '42');
    const workspaceId = (await owner.api.workspaces.get()).data!.find(
      (w) => w.role === 'owner',
    )!.id;
    await owner.api
      .workspaces({ workspaceId })
      ['discord-settings'].put({ enabled: false, own: false });
    await createIssue(owner.api, columnId, { assigneeUserId: member.userId });
    expect(await queuedDiscord()).toEqual([]);
  });
});
