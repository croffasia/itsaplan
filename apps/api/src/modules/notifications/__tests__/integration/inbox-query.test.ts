import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// A member of MKT with two notifications: assigned to an issue, then mentioned on it.
async function inboxWithTwo() {
  const owner = authedApi((await signUpTestUser()).cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  const view = (await owner.projects({ projectKey: 'MKT' }).get()).data!;
  const u = await signUpTestUser();
  const invite = await owner
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: u.email, role: 'member' });
  const member = authedApi(u.cookie);
  await member.invites({ token: invite.data!.token }).accept.post();
  const issue = await owner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId: view.columns[0].id, title: 'Task', assigneeUserId: u.userId });
  await owner
    .issues({ issueId: issue.data!.id })
    .patch({ description: `@${u.username} please size this` });
  return { member, projectId: view.project.id };
}

describe('inbox query', () => {
  beforeEach(resetDb);

  it('refuses a limit that is not a whole number from 1 to 100', async () => {
    const { member } = await inboxWithTwo();
    for (const limit of ['abc', '0', '101', '1.5']) {
      const res = await member.notifications.get({ query: { limit: limit as never } });
      expect(res.status).toBe(400);
    }
  });

  it('pages by limit and the cursor it gives', async () => {
    const { member } = await inboxWithTwo();

    const first = await member.notifications.get({ query: { limit: 1 } });
    expect(first.data!.items.map((n) => n.type)).toEqual(['mentioned']);
    const cursor = JSON.stringify(first.data!.nextCursor);
    const second = await member.notifications.get({ query: { limit: 1, cursor } });
    expect(second.data!.items.map((n) => n.type)).toEqual(['assigned']);
    expect(second.data!.nextCursor).toBeNull();

    const all = await member.notifications.get({ query: { limit: 100 } });
    expect(all.status).toBe(200);
    expect(all.data!.items).toHaveLength(2);
  });

  it('serves the first page for a cursor it did not give', async () => {
    const { member } = await inboxWithTwo();
    for (const cursor of [
      'not json',
      '1',
      '{"ts":"x","id":1}',
      '{"ts":"2026-01-01","id":"7"}',
      '{"ts":"2026-01-01","id":0}',
      '{"ts":"2026-01-01","id":2147483648}',
      '{"ts":"2026-01-01"}',
    ]) {
      const res = await member.notifications.get({ query: { cursor } });
      expect(res.status).toBe(200);
      expect(res.data!.items).toHaveLength(2);
    }
  });

  it('refuses a projectId that is not a whole number from 1 to 2147483647', async () => {
    const { member, projectId } = await inboxWithTwo();
    for (const value of ['abc', '1.5', '2147483648']) {
      const bad = { projectId: value as never };
      expect((await member.notifications.get({ query: bad })).status).toBe(400);
      expect((await member.notifications.unread.get({ query: bad })).status).toBe(400);
      expect((await member.notifications.delete(undefined, { query: bad })).status).toBe(400);
    }

    const edge = { projectId: 2147483647 };
    expect((await member.notifications.get({ query: edge })).data!.items).toHaveLength(0);
    expect((await member.notifications.unread.get({ query: edge })).data).toEqual({ unread: 0 });
    const none = await member.notifications.delete(undefined, { query: { scope: 'all', ...edge } });
    expect(none.data!.count).toBe(0);

    expect((await member.notifications.get({ query: { projectId } })).data!.items).toHaveLength(2);
    const scoped = await member.notifications.unread.get({ query: { projectId } });
    expect(scoped.data).toEqual({ unread: 2 });
    // Last, because it deletes.
    const deleted = await member.notifications.delete(undefined, {
      query: { scope: 'all', projectId },
    });
    expect(deleted.data!.count).toBe(2);
  });
});
