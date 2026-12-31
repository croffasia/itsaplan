import { describe, it, expect, beforeEach } from 'bun:test';
import { db, initiative, issue, issueStatus } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// The initiative report reads the issues linked to the initiative now, and its burnup
// from the initiative's start.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

// Treaty turns date-shaped strings into Date objects on the way in.
const dayOf = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);

const project = (api: Api) => api.projects({ projectKey: 'MKT' });

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await project(asOwner).get();
  const col: Record<string, number> = {};
  for (const c of view.data!.columns) col[c.stateType] = c.id;
  return { owner, asOwner, col };
}

async function createInitiative(api: Api, body: Record<string, unknown> = {}) {
  const res = await project(api).initiatives.post({ title: 'Card payments', ...body });
  if (!res.data) throw new Error(`createInitiative failed with status ${res.status}`);
  return res.data;
}

async function createIssue(api: Api, columnId: number, body: Record<string, unknown> = {}) {
  const res = await project(api).issues.post({ title: 'Task', columnId, ...body });
  if (!res.data) throw new Error(`createIssue failed with status ${res.status}`);
  return res.data;
}

const report = async (api: Api, initiativeId: number) =>
  (await api.initiatives({ initiativeId }).report.get()).data!;

const count = (issues: number, points: number) => ({ issues, points });

describe('initiative report', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('counts the linked issues, by assignee and label, and charts them', async () => {
    const { owner, asOwner, col } = await setup();
    const launch = await createInitiative(asOwner, { targetDate: day(30) });
    const label = (await project(asOwner).labels.post({ name: 'Bug' })).data!;
    const base = { initiativeId: launch.id };
    await createIssue(asOwner, col.unstarted, {
      ...base,
      estimatePoints: 3,
      assigneeUserId: owner.userId,
      labelIds: [label.id],
    });
    await createIssue(asOwner, col.started, { ...base, estimatePoints: 2 });
    await createIssue(asOwner, col.completed, {
      ...base,
      estimatePoints: 5,
      assigneeUserId: owner.userId,
      labelIds: [label.id],
    });
    await createIssue(asOwner, col.canceled, { ...base, estimatePoints: 8, labelIds: [label.id] });
    await createIssue(asOwner, col.unstarted, { title: 'Not in the initiative' });

    const res = await asOwner.initiatives({ initiativeId: launch.id }).report.get();
    expect(res.status).toBe(200);
    const found = res.data!;
    expect(found.summary).toEqual({ scope: count(3, 10), completed: count(1, 5) });
    expect(found.people).toEqual([
      { userId: owner.userId, total: count(2, 8), completed: count(1, 5) },
      { userId: null, total: count(1, 2), completed: count(0, 0) },
    ]);
    expect(found.labels).toEqual([
      { labelId: label.id, total: count(2, 8), completed: count(1, 5) },
    ]);
    expect(found.waiting.map((w) => [w.projectKey, w.title])).toEqual([['MKT', 'Task']]);
    expect(found.workload.map((w) => [w.userId, w.points, w.usualPoints])).toEqual([
      [owner.userId, 8, null],
      [null, 2, null],
    ]);

    // A new initiative's burnup still reaches back two weeks, and ends today with the
    // summary's scope and completed issues.
    expect(found.burnup.days).toHaveLength(14);
    expect(dayOf(found.burnup.days.at(-1)!.date)).toBe(day(0));
    expect(found.burnup.days.at(-1)).toMatchObject({ scope: 3, started: 2, completed: 1 });
    expect(dayOf(found.burnup.targetDate)).toBe(day(30));
    expect(found.burnup.forecast.remaining).toBe(2);
  });

  it("starts the burnup at the initiative's start date", async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner, { startDate: day(-40) });
    const found = await report(asOwner, launch.id);
    expect(found.burnup.days).toHaveLength(41);
    expect(dayOf(found.burnup.days[0]!.date)).toBe(day(-40));
  });

  it('starts at the creation when the start date is later, and keeps at most 730 days', async () => {
    const { asOwner } = await setup();
    const later = await createInitiative(asOwner, { startDate: day(10) });
    await db
      .update(initiative)
      .set({ createdAt: new Date(`${day(-20)}T12:00:00Z`) })
      .where(eq(initiative.id, later.id));
    expect((await report(asOwner, later.id)).burnup.days).toHaveLength(21);

    const old = await createInitiative(asOwner, { startDate: '2001-01-01' });
    expect((await report(asOwner, old.id)).burnup.days).toHaveLength(730);
  });

  it('leaves out an issue archived unfinished and keeps an archived completed one', async () => {
    const { asOwner, col } = await setup();
    const launch = await createInitiative(asOwner);
    const base = { initiativeId: launch.id };
    const open = await createIssue(asOwner, col.unstarted, base);
    const done = await createIssue(asOwner, col.completed, base);
    await asOwner.issues({ issueId: open.id }).archive.post();
    await asOwner.issues({ issueId: done.id }).archive.post();
    expect((await report(asOwner, launch.id)).summary).toEqual({
      scope: count(1, 0),
      completed: count(1, 0),
    });
  });

  it('measures time in columns and the time logged on the issues', async () => {
    const { owner, asOwner, col } = await setup();
    const launch = await createInitiative(asOwner);
    const done = await createIssue(asOwner, col.started, {
      initiativeId: launch.id,
      assigneeUserId: owner.userId,
      estimateMinutes: 120,
    });
    // Two days in progress before it was done.
    await db
      .update(issueStatus)
      .set({ enteredAt: new Date(Date.now() - 2 * 86_400_000) })
      .where(eq(issueStatus.issueId, done.id));
    await asOwner.issues({ issueId: done.id }).patch({ columnId: col.completed });
    const outside = await createIssue(asOwner, col.started);
    await asOwner.issues({ issueId: done.id }).worklogs.post({ minutes: 90, spentOn: day(-30) });
    await asOwner.issues({ issueId: outside.id }).worklogs.post({ minutes: 500, spentOn: day(0) });

    const found = await report(asOwner, launch.id);
    expect(found.timeInColumns.cycleTimeDays).toBeCloseTo(2, 1);
    expect(found.timeInColumns.columns).toEqual([
      { columnId: col.started, name: expect.any(String), days: expect.closeTo(2, 1) },
    ]);
    expect(found.logged).toEqual({
      people: [{ userId: owner.userId, loggedMinutes: 90, estimateMinutes: 120 }],
      total: { loggedMinutes: 90, estimateMinutes: 120 },
    });
  });

  it('sums minutes past the int range', async () => {
    const { owner, asOwner, col } = await setup();
    const launch = await createInitiative(asOwner);
    const estimated = {
      initiativeId: launch.id,
      assigneeUserId: owner.userId,
      estimateMinutes: 1,
    };
    await createIssue(asOwner, col.started, estimated);
    await createIssue(asOwner, col.started, estimated);
    // An import can bring estimates larger than the routes take.
    await db.update(issue).set({ estimateMinutes: 2_000_000_000 });
    const res = await asOwner.initiatives({ initiativeId: launch.id }).report.get();
    expect(res.status).toBe(200);
    expect(res.data!.logged.total.estimateMinutes).toBe(4_000_000_000);
  });

  it('reports an initiative with no issues as empty', async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner);
    const found = await report(asOwner, launch.id);
    expect(found.summary).toEqual({ scope: count(0, 0), completed: count(0, 0) });
    expect(found.people).toEqual([]);
    expect(found.burnup.forecast.projectedDate).toBeNull();
  });

  it('404s on an unknown initiative', async () => {
    const { asOwner } = await setup();
    const res = await asOwner.initiatives({ initiativeId: 999999 }).report.get();
    expect(res.status).toBe(404);
  });

  it('denies a non-member', async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner);
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await outsider.initiatives({ initiativeId: launch.id }).report.get()).status).toBe(404);
  });

  // The report names issues and their assignees, so initiative read is not enough.
  it('needs work item read as well as initiative read', async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner);
    const role = await createRole(asOwner, 'MKT', {
      name: 'Initiatives only',
      permissions: { initiatives: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    expect((await asMember.initiatives({ initiativeId: launch.id }).report.get()).status).toBe(403);

    const both = await createRole(asOwner, 'MKT', {
      name: 'Initiatives and issues',
      permissions: { initiatives: { read: true }, work_items: { read: true } },
    });
    const asReader = await addProjectMember(asOwner, 'MKT', both.data!.id);
    expect((await asReader.initiatives({ initiativeId: launch.id }).report.get()).status).toBe(200);
  });

  it('is closed while the project has initiatives turned off', async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner);
    await project(asOwner).settings.patch({ features: { initiatives: false } });
    expect((await asOwner.initiatives({ initiativeId: launch.id }).report.get()).status).toBe(403);
  });

  it('refuses an initiative id that is not a number', async () => {
    const { asOwner } = await setup();
    const res = await asOwner.initiatives({ initiativeId: 'abc' }).report.get();
    expect(res.status).toBe(400);
  });
});

// A dashboard reads an initiative with its report's summary and burnup in one request.
describe('initiative progress', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("gives the initiative with its report's summary and burnup", async () => {
    const { asOwner, col } = await setup();
    const launch = await createInitiative(asOwner, { startDate: day(-10), targetDate: day(30) });
    const base = { initiativeId: launch.id };
    await createIssue(asOwner, col.unstarted, { ...base, estimatePoints: 3 });
    await createIssue(asOwner, col.completed, { ...base, estimatePoints: 5 });

    const res = await asOwner.initiatives({ initiativeId: launch.id }).progress.get();
    expect(res.status).toBe(200);
    const full = await report(asOwner, launch.id);
    expect(res.data!.summary).toEqual(full.summary);
    expect(res.data!.burnup).toEqual(full.burnup);
    expect(res.data!.initiative).toMatchObject({
      id: launch.id,
      title: 'Card payments',
      progress: { total: 2, completed: 1 },
      health: expect.any(String),
    });
  });

  it('counts only the issues of the projects the reader reads them in', async () => {
    const { asOwner, col } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const launch = await createInitiative(asOwner);
    await createIssue(asOwner, col.unstarted, { initiativeId: launch.id, estimatePoints: 3 });
    const asOps = await addProjectMember(asOwner, 'OPS');
    const progress = async (api: Api) =>
      (await api.initiatives({ initiativeId: launch.id }).progress.get()).data!.summary;

    expect(await progress(asOwner)).toEqual({ scope: count(1, 3), completed: count(0, 0) });
    expect(await progress(asOps)).toEqual({ scope: count(0, 0), completed: count(0, 0) });
  });

  it('needs work item read as well as initiative read', async () => {
    const { asOwner } = await setup();
    const launch = await createInitiative(asOwner);
    const role = await createRole(asOwner, 'MKT', {
      name: 'Initiatives only',
      permissions: { initiatives: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    const progress = (api: Api) => api.initiatives({ initiativeId: launch.id }).progress.get();
    expect((await progress(asMember)).status).toBe(403);

    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await progress(outsider)).status).toBe(404);
    expect((await asOwner.initiatives({ initiativeId: 999999 }).progress.get()).status).toBe(404);
  });
});
