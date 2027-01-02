import { beforeEach, describe, expect, it } from 'bun:test';
import { db, issue, issueStatus } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject, type Api } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

const projectKey = 'MKT';
const day = '2024-02-29';

function report(api: Api, query: { from?: string; to?: string; initiativeId?: number } = {}) {
  return api.projects({ projectKey }).analytics.management.get({ query });
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: projectKey, name: 'Marketing' });
  const project = api.projects({ projectKey });
  const { columns } = (await project.get()).data!;
  const column = (state: string) => columns.find((c) => c.stateType === state)!.id;
  const create = async (
    state: 'started' | 'completed' | 'canceled',
    fields: Partial<Parameters<typeof project.issues.post>[0]> = {},
  ) => {
    const res = await project.issues.post({ title: 'Task', columnId: column(state), ...fields });
    expect(res.status).toBe(201);
    return res.data!.id;
  };
  return { api, owner, project, create, column };
}

async function log(api: Api, issueId: number, minutes: number, spentOn = day) {
  const res = await api.issues({ issueId }).worklogs.post({ minutes, spentOn });
  expect(res.status).toBe(201);
}

// The API has no way to create an issue in the past.
async function backdate(id: number, when: string) {
  const createdAt = new Date(when);
  await db.update(issue).set({ createdAt }).where(eq(issue.id, id));
  await db.update(issueStatus).set({ enteredAt: createdAt }).where(eq(issueStatus.issueId, id));
}

describe('project management report', () => {
  beforeEach(resetDb);

  it('gives estimates to the assignee once and each entry to its author', async () => {
    const { api, owner, create } = await setup();
    const member = await joinProject(api, projectKey, { name: 'Reviewer' });
    const mine = { assigneeUserId: owner.userId };
    const done = await create('completed', {
      ...mine,
      estimateMinutes: 120,
      estimatePoints: 2.5,
      dueDate: '2099-01-01',
    });
    await create('started', { ...mine, estimateMinutes: 30, estimatePoints: 1, dueDate: day });
    await log(api, done, 20);
    await log(member.api, done, 45);
    await log(member.api, done, 15);

    const res = await report(member.api);
    expect(res.status).toBe(200);
    expect(res.data!.people).toHaveLength(2);
    expect(res.data!.people.find((p) => p.userId === owner.userId)).toMatchObject({
      name: 'Owner',
      assigned: 2,
      completed: 1,
      overdue: 1,
      withDueDate: 1,
      onTime: 1,
      estimateMinutes: 150,
      completedMinutes: 120,
      points: 3.5,
      completedPoints: 2.5,
      loggedMinutes: 20,
    });
    expect(res.data!.people.find((p) => p.userId === member.userId)).toMatchObject({
      name: 'Reviewer',
      assigned: 0,
      completed: 0,
      estimateMinutes: 0,
      loggedMinutes: 60,
    });
  });

  it('includes both UTC boundaries and counts work by its day even after closing', async () => {
    const { api, owner, create, column } = await setup();
    const mine = { assigneeUserId: owner.userId };
    const earlier = await create('completed', { ...mine, estimateMinutes: 90 });
    await backdate(earlier, '2024-02-28T23:59:59.999Z');
    await log(api, earlier, 15, '2024-02-28');
    await log(api, earlier, 30);
    await log(api, earlier, 45, '2024-03-01');
    await backdate(
      await create('completed', { ...mine, dueDate: '2024-02-28' }),
      day + 'T00:00:00Z',
    );
    await backdate(await create('completed', { ...mine, dueDate: day }), day + 'T23:59:59.999Z');
    const closedLater = await create('started', { ...mine, dueDate: day });
    await backdate(closedLater, day + 'T12:00:00Z');
    const moved = await api
      .issues({ issueId: closedLater })
      .patch({ columnId: column('completed') });
    expect(moved.status).toBe(200);
    await backdate(await create('started', mine), '2024-03-01T00:00:00Z');

    const res = await report(api, { from: day, to: day });
    expect(res.data?.people).toMatchObject([
      {
        userId: owner.userId,
        assigned: 3,
        completed: 2,
        withDueDate: 2,
        onTime: 1,
        overdue: 0,
        estimateMinutes: 0,
        loggedMinutes: 30,
      },
    ]);
  });

  it('keeps issues in the report when a column changes state type', async () => {
    const { api, project, create, column } = await setup();
    await create('started', { estimateMinutes: 45, dueDate: day });
    await create('completed', { estimateMinutes: 15 });
    await project.columns({ columnId: column('started') }).patch({ stateType: 'completed' });
    await project.columns({ columnId: column('completed') }).patch({ stateType: 'started' });

    expect((await report(api)).data?.people).toMatchObject([
      { assigned: 2, completed: 1, estimateMinutes: 60, completedMinutes: 45, withDueDate: 0 },
    ]);
  });

  it('counts a blocked task once and ignores completed blockers', async () => {
    const { api, create, column } = await setup();
    const targetIssueId = await create('started');
    const blockers = [await create('started'), await create('started')];
    for (const issueId of blockers) {
      await api.issues({ issueId }).links.post({ targetIssueId, kind: 'blocks' });
    }
    expect((await report(api)).data?.people).toMatchObject([
      { userId: null, assigned: 3, blocked: 1 },
    ]);

    const columnId = column('completed');
    for (const issueId of blockers) await api.issues({ issueId }).patch({ columnId });
    expect((await report(api)).data?.people).toMatchObject([{ completed: 2, blocked: 0 }]);
  });

  it('counts blockers closed after the period even outside the selected initiative', async () => {
    const { api, create, project, column } = await setup();
    const initiativeId = (await project.initiatives.post({ title: 'Launch' })).data!.id;
    const targetIssueId = await create('started', { initiativeId });
    const issueId = await create('started');
    for (const id of [targetIssueId, issueId]) await backdate(id, day + 'T12:00:00Z');
    await log(api, issueId, 30);
    await api.issues({ issueId }).links.post({ targetIssueId, kind: 'blocks' });
    const moved = await api.issues({ issueId }).patch({ columnId: column('completed') });
    expect(moved.status).toBe(200);

    expect((await report(api, { to: day, initiativeId })).data?.people).toMatchObject([
      { assigned: 1, blocked: 1, loggedMinutes: 0 },
    ]);
  });

  it('ignores blockers created after the period', async () => {
    const { api, create } = await setup();
    const targetIssueId = await create('started');
    await backdate(targetIssueId, day + 'T12:00:00Z');
    const issueId = await create('started');
    await api.issues({ issueId }).links.post({ targetIssueId, kind: 'blocks' });
    expect((await report(api, { to: day })).data?.people).toMatchObject([
      { assigned: 1, blocked: 0 },
    ]);
  });

  it('scopes both assignments and logs to active issues in the project and initiative', async () => {
    const { api, create, project, owner } = await setup();
    const initiativeId = (await project.initiatives.post({ title: 'Launch' })).data!.id;
    const task = { initiativeId, assigneeUserId: owner.userId };
    const archived = await create('started', task);
    await log(api, archived, 60);
    await api.issues({ issueId: archived }).archive.post();
    await log(api, await create('canceled', task), 45);
    await log(api, await create('started'), 30);

    await createProject(api, { key: 'OPS', name: 'Operations' });
    const ops = api.projects({ projectKey: 'OPS' });
    const columnId = (await ops.get()).data!.columns[0].id;
    const other = await ops.issues.post({ title: 'Other', columnId, ...task });
    await log(api, other.data!.id, 90);

    expect((await report(api, { initiativeId })).data).toEqual({ people: [] });
    await log(api, await create('started', task), 15);
    expect((await report(api, { initiativeId })).data?.people).toMatchObject([
      { userId: owner.userId, assigned: 1, loggedMinutes: 15 },
    ]);
  });

  it('rejects invalid days, reversed ranges and invalid initiative ids', async () => {
    const { api } = await setup();
    for (const query of [
      { from: '2023-02-29' },
      { to: '0000-01-01' },
      { from: '2024-03-01', to: day },
      { initiativeId: 0 },
      { initiativeId: 1.5 },
      { initiativeId: 2147483648 },
    ]) {
      expect((await report(api, query)).status).toBe(400);
    }
  });

  it('requires dashboard access even for a member who can read work items', async () => {
    const { api } = await setup();
    const outsider = await signUpTestUser();
    expect((await report(authedApi(outsider.cookie))).status).toBe(403);
    const role = await createRole(api, projectKey, {
      name: 'Issues only',
      permissions: { work_items: { read: true } },
    });
    const member = await joinProject(api, projectKey, { roleId: role.data!.id });
    expect((await report(member.api)).status).toBe(403);
  });

  it('respects the project switches for dashboards and initiatives', async () => {
    const { api, project } = await setup();
    const launch = await project.initiatives.post({ title: 'Launch' });
    await project.settings.patch({ features: { initiatives: false } });
    expect((await report(api, { initiativeId: launch.data!.id })).status).toBe(403);
    expect((await report(api)).status).toBe(200);
    await project.settings.patch({ features: { dashboards: false } });
    expect((await report(api)).status).toBe(403);
  });

  it('hides an initiative the reader cannot access', async () => {
    const { api, owner } = await setup();
    const workspaceId = owner.workspaceId!;
    const team = await api.teams.post({ name: 'Design', slug: 'design', workspaceId });
    const brand = await api
      .workspaces({ workspaceId })
      .initiatives.post({ title: 'Brand', teamId: team.data!.id });
    const member = await joinProject(api, projectKey);
    const query = { initiativeId: brand.data!.id };
    expect((await report(member.api, query)).status).toBe(404);
    expect((await report(api, query)).status).toBe(200);
  });
});
