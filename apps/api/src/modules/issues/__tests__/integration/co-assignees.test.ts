import { describe, it, expect, beforeEach } from 'bun:test';
import { api, authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The people an issue is assigned to besides its assignee. The assignee stays the
// one owner; PATCH /issues/:issueId { coAssigneeUserIds } replaces the others, and
// a filter on the assignee finds an issue by any of them.

interface Member {
  api: Api;
  userId: string;
}

async function setup(): Promise<{ owner: Member; columnId: number }> {
  const u = await signUpTestUser();
  const owner = authedApi(u.cookie);
  await createProject(owner, { key: 'MKT', name: 'Marketing' });
  const view = await owner.projects({ projectKey: 'MKT' }).get();
  return { owner: { api: owner, userId: u.userId }, columnId: view.data!.columns[0].id };
}

async function addMember(owner: Member): Promise<Member> {
  const u = await signUpTestUser();
  const invite = await owner.api
    .projects({ projectKey: 'MKT' })
    .invites.post({ email: u.email, role: 'member' });
  const member = authedApi(u.cookie);
  await member.invites({ token: invite.data!.token }).accept.post();
  return { api: member, userId: u.userId };
}

function createIssue(client: Api, columnId: number, patch: Record<string, unknown> = {}) {
  return client.projects({ projectKey: 'MKT' }).issues.post({ columnId, title: 'Task', ...patch });
}

describe('issue co-assignees', () => {
  beforeEach(resetDb);

  it('keeps the assignee as the owner and the others as co-assignees, once each', async () => {
    const { owner, columnId } = await setup();
    const second = await addMember(owner);
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: owner.userId });
    const issueId = issue.data!.id;

    const res = await owner.api.issues({ issueId }).patch({
      coAssigneeUserIds: [second.userId, owner.userId, second.userId],
    });

    expect(res.status).toBe(200);
    expect(res.data!.assigneeUserId).toBe(owner.userId);
    expect(res.data!.coAssigneeUserIds).toEqual([second.userId]);
    const read = await owner.api.issues({ issueId }).get();
    expect(read.data!.coAssigneeUserIds).toEqual([second.userId]);
    // Being assigned subscribes them, as it does the assignee.
    expect(read.data!.watchers.map((w) => w.userId)).toContain(second.userId);
  });

  it.each([
    { case: 'takes members', outsider: false, status: 201 },
    { case: 'refuses a non-member before the issue exists', outsider: true, status: 400 },
  ])('creating an issue with co-assignees $case', async ({ outsider, status }) => {
    const { owner, columnId } = await setup();
    const second = await addMember(owner);
    const coAssignee = outsider ? (await signUpTestUser()).userId : second.userId;

    const created = await createIssue(owner.api, columnId, {
      assigneeUserId: owner.userId,
      coAssigneeUserIds: [coAssignee],
    });

    expect(created.status).toBe(status);
    if (!outsider) expect(created.data!.coAssigneeUserIds).toEqual([second.userId]);
    const board = await owner.api.projects({ projectKey: 'MKT' }).issues.get();
    expect(board.data!.length).toBe(outsider ? 0 : 1);
  });

  it.each([
    { case: 'is not a project member', assigned: true, status: 400 },
    { case: 'joins an issue with no assignee', assigned: false, status: 200 },
  ])('refuses or drops a co-assignee who $case', async ({ assigned, status }) => {
    const { owner, columnId } = await setup();
    const outsider = await signUpTestUser();
    const second = await addMember(owner);
    const issue = await createIssue(
      owner.api,
      columnId,
      assigned ? { assigneeUserId: owner.userId } : {},
    );

    const res = await owner.api.issues({ issueId: issue.data!.id }).patch({
      coAssigneeUserIds: assigned ? [outsider.userId] : [second.userId],
    });

    expect(res.status).toBe(status);
    const read = await owner.api.issues({ issueId: issue.data!.id }).get();
    expect(read.data!.coAssigneeUserIds).toEqual([]);
  });

  it.each([
    { case: 'a co-assignee becomes the assignee', next: 'second', left: [] },
    { case: 'the assignee is removed', next: null, left: [] },
    { case: 'another member becomes the assignee', next: 'third', left: ['second'] },
  ] as const)('updates the co-assignees when $case', async ({ next, left }) => {
    const { owner, columnId } = await setup();
    const members = { second: await addMember(owner), third: await addMember(owner) };
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: owner.userId });
    const issueId = issue.data!.id;
    await owner.api.issues({ issueId }).patch({ coAssigneeUserIds: [members.second.userId] });

    const res = await owner.api
      .issues({ issueId })
      .patch({ assigneeUserId: next ? members[next].userId : null });

    expect(res.data!.coAssigneeUserIds).toEqual(left.map((name) => members[name].userId));
  });

  it.each([
    { case: 'are not members of the target', assignee: 'owner', invited: false },
    { case: 'lose the assignee there', assignee: 'second', invited: true },
  ] as const)('drops co-assignees on a move when they $case', async ({ assignee, invited }) => {
    const { owner, columnId } = await setup();
    const second = await addMember(owner);
    const third = await addMember(owner);
    await createProject(owner.api, { key: 'OPS', name: 'Operations' });
    if (invited) {
      await owner.api
        .projects({ projectKey: 'OPS' })
        .members.post({ userId: third.userId, role: 'member' });
    }
    const ops = await owner.api.projects({ projectKey: 'OPS' }).get();
    const issue = await createIssue(owner.api, columnId, {
      assigneeUserId: assignee === 'owner' ? owner.userId : second.userId,
    });
    const issueId = issue.data!.id;
    await owner.api.issues({ issueId }).patch({ coAssigneeUserIds: [third.userId] });

    const moved = await owner.api
      .issues({ issueId })
      .move.post({ projectId: ops.data!.project.id });

    expect(moved.status).toBe(200);
    expect(moved.data!.coAssigneeUserIds).toEqual([]);
  });

  it.each([
    { case: 'a co-assignee', who: 'second', shown: true },
    { case: 'not assigned at all', who: 'third', shown: false },
  ] as const)('finds an issue by assignee when the person is $case', async ({ who, shown }) => {
    const { owner, columnId } = await setup();
    const members = { second: await addMember(owner), third: await addMember(owner) };
    const issue = await createIssue(owner.api, columnId, { assigneeUserId: owner.userId });
    await owner.api
      .issues({ issueId: issue.data!.id })
      .patch({ coAssigneeUserIds: [members.second.userId] });
    const view = await owner.api.projects({ projectKey: 'MKT' }).views.post({
      name: 'Mine',
      filters: {
        conditions: [{ id: 'c1', field: 'assignee', op: 'is', values: [members[who].userId] }],
      },
    });
    const token = (await owner.api.views({ viewId: view.data!.id }).share.post()).data!.token;

    const shared = await api.share.view({ token }).get();
    const ids = shared.data.issues.map((i: { id: number }) => i.id);

    expect(ids.includes(issue.data!.id)).toBe(shown);
  });
});
