import { beforeEach, describe, expect, it } from 'bun:test';
import { db, issueCycle, issueStatus } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember, joinProject } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// The dashboards read the running cycles in one request: each with its report's summary and
// day series, and what each person holds on them against their usual.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

const project = (api: Api, key = 'MKT') => api.projects({ projectKey: key });

async function columnsOf(api: Api, key: string) {
  const columns = (await project(api, key).get()).data!.columns;
  const of = (stateType: string) => columns.find((c) => c.stateType === stateType)!.id;
  return { todo: of('unstarted'), done: of('completed') };
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  return { owner, asOwner, workspaceId: owner.workspaceId!, col: await columnsOf(asOwner, 'MKT') };
}

async function createCycle(api: Api, name: string, start: number, end: number, key = 'MKT') {
  const res = await project(api, key).cycles.post({
    name,
    startDate: day(start),
    endDate: day(end),
  });
  if (!res.data) throw new Error(`createCycle failed with status ${res.status}`);
  return res.data;
}

async function createIssue(
  api: Api,
  columnId: number,
  body: Record<string, unknown> = {},
  key = 'MKT',
) {
  const res = await project(api, key).issues.post({ title: 'Task', columnId, ...body });
  if (!res.data) throw new Error(`createIssue failed with status ${res.status}`);
  return res.data;
}

// A finished cycle takes no issues through the API, so a completed issue is put on it
// directly, on the board and completed from the first hours of its first day.
async function doneOnPastCycle(
  api: Api,
  col: { done: number },
  past: { id: number; startDate: unknown },
  body: Record<string, unknown>,
) {
  const one = await createIssue(api, col.done, body);
  const start = new Date(past.startDate as string).toISOString().slice(0, 10);
  await db
    .insert(issueCycle)
    .values({ issueId: one.id, cycleId: past.id, enteredAt: new Date(`${start}T01:00:00Z`) });
  await db
    .update(issueStatus)
    .set({ enteredAt: new Date(`${start}T02:00:00Z`) })
    .where(eq(issueStatus.issueId, one.id));
}

async function report(api: Api, cycleId: number) {
  const res = await api.cycles({ cycleId }).report.get();
  if (!res.data) throw new Error(`report failed with status ${res.status}`);
  return res.data;
}

describe('active cycles', () => {
  beforeEach(resetDb);

  it("lists a project's running cycle with its report's summary and day series", async () => {
    const { asOwner, col } = await setup();
    await createCycle(asOwner, 'Past', -20, -14);
    const now = await createCycle(asOwner, 'Now', -2, 4);
    await createCycle(asOwner, 'Next', 5, 11);
    await createIssue(asOwner, col.todo, { cycleId: now.id, estimatePoints: 3 });
    await createIssue(asOwner, col.done, { cycleId: now.id, estimatePoints: 2 });

    const res = await project(asOwner).cycles.active.get();
    expect(res.status).toBe(200);
    expect(res.data!.map((c) => c.name)).toEqual(['Now']);
    const full = await report(asOwner, now.id);
    expect(res.data![0]).toMatchObject({
      status: 'active',
      projectKey: 'MKT',
      projectName: 'Marketing',
      progress: { total: 2, completed: 1 },
      summary: full.summary,
      days: full.days,
    });
    expect(res.data![0]!.days).toHaveLength(3);
  });

  it("gives a project its team's running cycle over the team's projects", async () => {
    const { asOwner, col } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const teamId = (await project(asOwner).get()).data!.project.teamId;
    const switched = await asOwner.teams({ teamId })['cycle-mode'].put({
      teamCycles: true,
      firstCycle: { name: 'Sprint 1', startDate: day(0), endDate: day(13) },
    });
    const sprint = switched.data!.cycle!;
    await createIssue(asOwner, col.todo, { cycleId: sprint.id });
    const ops = await columnsOf(asOwner, 'OPS');
    await createIssue(asOwner, ops.todo, { cycleId: sprint.id, estimatePoints: 5 }, 'OPS');

    const res = await project(asOwner).cycles.active.get();
    expect(res.data).toHaveLength(1);
    expect(res.data![0]).toMatchObject({
      id: sprint.id,
      teamId,
      projectKey: null,
      progress: { total: 2 },
      summary: { scope: { issues: 2, points: 5 } },
    });
  });

  it('reads every running cycle of a workspace, each with its own series', async () => {
    const { asOwner, col, workspaceId } = await setup();
    const mkt = await createCycle(asOwner, 'MKT now', -3, 3);
    await createIssue(asOwner, col.todo, { cycleId: mkt.id });
    const design = (await asOwner.teams.post({ name: 'Design', slug: 'design', workspaceId }))
      .data!;
    await asOwner.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
    const des = await createCycle(asOwner, 'DES now', -1, 6, 'DES');
    const desCol = await columnsOf(asOwner, 'DES');
    await createIssue(asOwner, desCol.todo, { cycleId: des.id, estimatePoints: 5 }, 'DES');
    await createIssue(asOwner, desCol.done, { cycleId: des.id }, 'DES');

    const res = await asOwner.workspaces({ workspaceId }).cycles.active.get({ query: {} });
    expect(res.status).toBe(200);
    expect(res.data!.map((c) => [c.name, c.projectKey, c.teamName])).toEqual([
      ['MKT now', 'MKT', expect.any(String)],
      ['DES now', 'DES', 'Design'],
    ]);
    for (const c of res.data!) {
      const full = await report(asOwner, c.id);
      expect(c.summary).toEqual(full.summary);
      expect(c.days).toEqual(full.days);
    }

    const desId = (await project(asOwner, 'DES').get()).data!.project.id;
    const narrowed = await asOwner
      .workspaces({ workspaceId })
      .cycles.active.get({ query: { ids: String(desId) } });
    expect(narrowed.data!.map((c) => c.name)).toEqual(['DES now']);
  });

  it('sets what each person holds on the running cycles against their usual', async () => {
    const { owner, asOwner, col, workspaceId } = await setup();
    const member = await signUpTestUser({ name: 'Member' });
    const invite = await project(asOwner).invites.post({ email: member.email, role: 'member' });
    await authedApi(member.cookie).invites({ token: invite.data!.token }).accept.post();
    const past = await createCycle(asOwner, 'Past', -20, -14);
    const now = await createCycle(asOwner, 'Now', -1, 6);
    const mine = { assigneeUserId: owner.userId };
    const theirs = { assigneeUserId: member.userId };
    await doneOnPastCycle(asOwner, col, past, { ...mine, estimatePoints: 4, estimateMinutes: 60 });
    await doneOnPastCycle(asOwner, col, past, { ...theirs, estimatePoints: 2 });
    const plan = { cycleId: now.id };
    await createIssue(asOwner, col.todo, {
      ...plan,
      ...mine,
      estimatePoints: 5,
      estimateMinutes: 120,
    });
    await createIssue(asOwner, col.done, {
      ...plan,
      ...mine,
      estimatePoints: 3,
      estimateMinutes: 60,
    });
    await createIssue(asOwner, col.todo, { ...plan, ...theirs, estimatePoints: 2 });
    await createIssue(asOwner, col.todo, { ...plan, estimatePoints: 1 });

    const res = await project(asOwner).cycles.active.load.get();
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      planned: { issues: 4, points: 11, minutes: 180 },
      usual: { issues: 2, points: 6, minutes: 60 },
      people: [
        {
          userId: owner.userId,
          planned: { issues: 2, points: 8, minutes: 180 },
          usual: { issues: 1, points: 4, minutes: 60 },
        },
        {
          userId: member.userId,
          planned: { issues: 1, points: 2, minutes: 0 },
          usual: { issues: 1, points: 2, minutes: 0 },
        },
        { userId: null, planned: { issues: 1, points: 1, minutes: 0 }, usual: null },
      ],
    });
    const home = await asOwner.workspaces({ workspaceId }).cycles.active.load.get({ query: {} });
    expect(home.data).toEqual(res.data!);
  });

  it('gives an empty load without a running cycle', async () => {
    const { asOwner, workspaceId } = await setup();
    await createCycle(asOwner, 'Next', 3, 9);
    const empty = { planned: { issues: 0, points: 0, minutes: 0 }, usual: null, people: [] };
    expect((await project(asOwner).cycles.active.get()).data).toEqual([]);
    expect((await project(asOwner).cycles.active.load.get()).data).toEqual(empty);
    expect(
      (await asOwner.workspaces({ workspaceId }).cycles.active.load.get({ query: {} })).data,
    ).toEqual(empty);
  });

  // The cycles and their counts read with cycle read; the load names people, so it reads the
  // issues too.
  it('counts with cycle read and needs work item read for the load', async () => {
    const { asOwner, workspaceId } = await setup();
    await createCycle(asOwner, 'Now', 0, 6);
    const role = await createRole(asOwner, 'MKT', {
      name: 'Cycles only',
      permissions: { cycles: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    expect((await project(asMember).cycles.active.get()).data!.map((c) => c.name)).toEqual(['Now']);
    expect((await project(asMember).cycles.active.load.get()).status).toBe(403);
    const home = asMember.workspaces({ workspaceId }).cycles.active;
    expect((await home.get({ query: {} })).data!.map((c) => c.name)).toEqual(['Now']);
    expect((await home.load.get({ query: {} })).status).toBe(403);

    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await project(outsider).cycles.active.get()).status).toBe(403);
    expect((await project(outsider).cycles.active.load.get()).status).toBe(403);
    expect(
      (await outsider.workspaces({ workspaceId }).cycles.active.get({ query: {} })).status,
    ).toBe(404);
  });

  it("needs work item read in the dashboard's own project for its load", async () => {
    const { asOwner } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    await createCycle(asOwner, 'Now', 0, 6);
    const role = await createRole(asOwner, 'MKT', {
      name: 'Cycles only',
      permissions: { cycles: { read: true } },
    });
    const member = await joinProject(asOwner, 'MKT', { roleId: role.data!.id });
    await project(asOwner, 'OPS').members.post({ userId: member.userId, role: 'member' });

    expect((await project(member.api).cycles.active.load.get()).status).toBe(403);
    expect((await project(member.api, 'OPS').cycles.active.load.get()).status).toBe(200);
  });

  it('is closed while the project has cycles turned off', async () => {
    const { asOwner } = await setup();
    await createCycle(asOwner, 'Now', 0, 6);
    await project(asOwner).settings.patch({ features: { cycles: false } });
    expect((await project(asOwner).cycles.active.get()).status).toBe(403);
  });
});
