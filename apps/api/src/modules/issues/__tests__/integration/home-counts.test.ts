import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser, verifyTestEmail } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

const today = new Date().toISOString().slice(0, 10);
const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

async function setup() {
  const owner = await signUpTestUser();
  const asOwner = authedApi(owner.cookie);
  const project = (await createProject(asOwner, { key: 'MKT', name: 'Marketing' })).data!;
  const columns = (await asOwner.projects({ projectKey: 'MKT' }).get()).data!.columns;
  const open = columns.find((c) => c.stateType === 'unstarted') ?? columns[0];
  const done = columns.find((c) => c.stateType === 'completed')!;
  const member = await signUpTestUser({ team: false });
  const invite = (
    await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: member.email, role: 'member' })
  ).data!;
  const asMember = authedApi(member.cookie);
  await asMember.invites({ token: invite.token }).accept.post();
  const create = (client: typeof asOwner, body: Record<string, unknown>) =>
    client
      .projects({ projectKey: 'MKT' })
      .issues.post({ columnId: open.id, title: 'Task', ...body })
      .then((r) => r.data!);
  return { owner, asOwner, asMember, project, done, create };
}

describe('home counts', () => {
  beforeEach(resetDb);

  it('counts due issues and unread mentions once, open issues, and invitations', async () => {
    const { owner, asOwner, asMember, project, done, create } = await setup();
    const overdue = await create(asOwner, { assigneeUserId: owner.userId, dueDate: yesterday });
    await create(asOwner, { assigneeUserId: owner.userId });
    await create(asOwner, { assigneeUserId: owner.userId, columnId: done.id, dueDate: today });
    const mentioned = await create(asMember, {});
    await asMember.issues({ issueId: mentioned.id }).patch({ description: `@${owner.username}` });
    await asMember.issues({ issueId: overdue.id }).patch({ description: `@${owner.username}` });

    const all = await asOwner.me.home.counts.get({ query: { dueTo: today } });
    expect(all.status).toBe(200);
    expect(all.data).toEqual({ forYou: 2, myIssues: 2, invites: 0 });
    const picked = await asOwner.me.home.counts.get({
      query: { dueTo: today, projectIds: String(project.id) },
    });
    expect(picked.data).toEqual({ forYou: 2, myIssues: 2, invites: 0 });
    const none = await asOwner.me.home.counts.get({ query: { dueTo: today, projectIds: '' } });
    expect(none.data).toEqual({ forYou: 0, myIssues: 0, invites: 0 });
    const before = await asOwner.me.home.counts.get({ query: { dueTo: '2000-01-01' } });
    expect(before.data).toEqual({ forYou: 2, myIssues: 2, invites: 0 });
  });

  it('counts the invitations of a verified email in no project', async () => {
    const { asOwner } = await setup();
    const invitee = await signUpTestUser({ team: false });
    await asOwner
      .projects({ projectKey: 'MKT' })
      .invites.post({ email: invitee.email, role: 'member' });
    const asInvitee = authedApi(invitee.cookie);
    const unverified = await asInvitee.me.home.counts.get({ query: { dueTo: today } });
    expect(unverified.data).toEqual({ forYou: 0, myIssues: 0, invites: 0 });
    await verifyTestEmail(invitee.email);
    const verified = await asInvitee.me.home.counts.get({ query: { dueTo: today } });
    expect(verified.data).toEqual({ forYou: 0, myIssues: 0, invites: 1 });
  });

  it('rejects a due date that is no date', async () => {
    const { asOwner } = await setup();
    expect((await asOwner.me.home.counts.get({ query: { dueTo: 'soon' } })).status).toBe(400);
  });
});
