import { describe, it, expect, beforeEach } from 'bun:test';
import { db, issueCycle, issueStatus } from '@repo/db';
import { eq, inArray } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';

// The cycle report and velocity read the issue_cycle and issue_status stretches at a
// cycle's read moment: now while it runs, its end once finished.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

// Treaty turns date-shaped strings into Date objects on the way in.
const dayOf = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const col: Record<string, number> = {};
  for (const c of view.data!.columns) col[c.stateType] = c.id;
  return { owner, asOwner, col };
}

const project = (api: Api) => api.projects({ projectKey: 'MKT' });

async function createCycle(api: Api, name: string, startDate: string, endDate: string) {
  const res = await project(api).cycles.post({ name, startDate, endDate });
  if (!res.data) throw new Error(`createCycle failed with status ${res.status}`);
  return res.data;
}

async function createIssue(api: Api, columnId: number, body: Record<string, unknown> = {}) {
  const res = await project(api).issues.post({ title: 'Task', columnId, ...body });
  if (!res.data) throw new Error(`createIssue failed with status ${res.status}`);
  return res.data;
}

// No route plans an issue or moves it into a column in the past, so the stretches are
// moved back to an hour into the cycle's first day: planned, and on the board from then.
async function planOnFirstDay(startDate: string, issueIds: number[]) {
  const at = new Date(`${startDate}T01:00:00Z`);
  await db.update(issueCycle).set({ enteredAt: at }).where(inArray(issueCycle.issueId, issueIds));
  await db.update(issueStatus).set({ enteredAt: at }).where(inArray(issueStatus.issueId, issueIds));
}

const count = (issues: number, points: number) => ({ issues, points });

describe('cycle report', () => {
  beforeEach(async () => {
    await resetDb();
  });

  it('reports a running cycle: planned and added, started and completed, by day', async () => {
    const { owner, asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(-2), day(4));
    const label = (await project(asOwner).labels.post({ name: 'Bug' })).data!;
    const base = { cycleId: sprint.id };
    const todo = await createIssue(asOwner, col.unstarted, {
      ...base,
      estimatePoints: 3,
      assigneeUserId: owner.userId,
      labelIds: [label.id],
    });
    const doing = await createIssue(asOwner, col.started, { ...base, estimatePoints: 2 });
    const done = await createIssue(asOwner, col.completed, {
      ...base,
      estimatePoints: 5,
      assigneeUserId: owner.userId,
      labelIds: [label.id],
    });
    const canceled = await createIssue(asOwner, col.canceled, {
      ...base,
      estimatePoints: 8,
      labelIds: [label.id],
    });
    await planOnFirstDay(day(-2), [todo.id, doing.id, done.id, canceled.id]);
    const added = await createIssue(asOwner, col.unstarted, { ...base, title: 'Late' });
    await createIssue(asOwner, col.unstarted, { title: 'Not in the cycle' });

    const res = await asOwner.cycles({ cycleId: sprint.id }).report.get();
    expect(res.status).toBe(200);
    const report = res.data!;
    expect(report.summary).toEqual({
      scope: count(4, 10),
      planned: count(3, 10),
      added: count(1, 0),
      started: count(1, 2),
      completed: count(1, 5),
      movedOn: count(0, 0),
    });

    expect(report.days.map((d) => dayOf(d.date))).toEqual([day(-2), day(-1), day(0)]);
    expect(report.days[0]).toMatchObject({
      scope: count(3, 10),
      started: count(1, 2),
      completed: count(1, 5),
    });
    expect(report.days.at(-1)).toMatchObject({
      scope: report.summary.scope,
      started: report.summary.started,
      completed: report.summary.completed,
    });

    expect(report.addedIssues).toEqual([
      {
        id: added.id,
        projectKey: 'MKT',
        sequenceNumber: added.sequenceNumber,
        title: 'Late',
        stateType: 'unstarted',
        columnId: col.unstarted,
        points: null,
        enteredAt: expect.any(Date),
      },
    ]);
    expect(report.movedIssues).toEqual([]);
    expect(report.people).toEqual([
      { userId: owner.userId, total: count(2, 8), completed: count(1, 5) },
      { userId: null, total: count(2, 2), completed: count(0, 0) },
    ]);
    expect(report.labels).toEqual([
      { labelId: label.id, total: count(2, 8), completed: count(1, 5) },
    ]);
  });

  it('leaves out an issue archived unfinished and keeps an archived completed one', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(0), day(6));
    const open = await createIssue(asOwner, col.started, { cycleId: sprint.id });
    const done = await createIssue(asOwner, col.completed, { cycleId: sprint.id });
    await asOwner.issues({ issueId: open.id }).archive.post();
    await asOwner.issues({ issueId: done.id }).archive.post();

    const report = (await asOwner.cycles({ cycleId: sprint.id }).report.get()).data!;
    expect(report.summary).toMatchObject({ scope: count(1, 0), completed: count(1, 0) });
    expect(report.days).toHaveLength(1);
    expect(report.days[0]).toMatchObject({ scope: count(1, 0), completed: count(1, 0) });
  });

  // A history imported from the change log can miss the column an issue stood in for a while.
  it('keeps an issue in the scope while its column is unknown', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(-2), day(4));
    const doing = await createIssue(asOwner, col.started, {
      cycleId: sprint.id,
      estimatePoints: 2,
    });
    await planOnFirstDay(day(-2), [doing.id]);
    await db
      .update(issueStatus)
      .set({ enteredAt: new Date(`${day(-1)}T12:00:00Z`) })
      .where(eq(issueStatus.issueId, doing.id));

    const report = (await asOwner.cycles({ cycleId: sprint.id }).report.get()).data!;
    expect(report.days.map((d) => [d.scope, d.started])).toEqual([
      [count(1, 2), count(0, 0)],
      [count(1, 2), count(1, 2)],
      [count(1, 2), count(1, 2)],
    ]);
  });

  it('summarises a finished cycle with the issues moved on to the next one', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(-2), day(4));
    const next = await createCycle(asOwner, 'Sprint 2', day(5), day(11));
    const base = { cycleId: sprint.id };
    const done = await createIssue(asOwner, col.completed, { ...base, estimatePoints: 3 });
    const open = await createIssue(asOwner, col.started, { ...base, estimatePoints: 2 });
    const kept = await createIssue(asOwner, col.unstarted, { ...base, estimatePoints: 4 });
    const canceled = await createIssue(asOwner, col.canceled, base);
    await planOnFirstDay(day(-2), [done.id, open.id, kept.id, canceled.id]);
    const late = await createIssue(asOwner, col.unstarted, { ...base, estimatePoints: 1 });

    expect((await asOwner.cycles({ cycleId: sprint.id }).finish.post()).status).toBe(200);
    // Archived after the end: still in the cycle's scope, and the transfer leaves it.
    await asOwner.issues({ issueId: kept.id }).archive.post();
    const moved = await asOwner
      .cycles({ cycleId: sprint.id })
      .transfer.post({ targetCycleId: next.id });
    expect(moved.data).toEqual({ moved: 2 });
    // Closed in the next cycle: the report still shows where it was when this one ended.
    await asOwner.issues({ issueId: open.id }).patch({ columnId: col.completed });

    const report = (await asOwner.cycles({ cycleId: sprint.id }).report.get()).data!;
    expect(report.summary).toEqual({
      scope: count(4, 10),
      planned: count(3, 9),
      added: count(1, 1),
      started: count(1, 2),
      completed: count(1, 3),
      movedOn: count(2, 3),
    });
    // Finished today, so the series ends today.
    expect(report.days.map((d) => dayOf(d.date))).toEqual([day(-2), day(-1), day(0)]);
    const toCycle = { id: next.id, name: 'Sprint 2' };
    expect(report.movedIssues).toMatchObject([
      { id: open.id, stateType: 'started', columnId: col.started, points: 2, toCycle },
      { id: late.id, stateType: 'unstarted', columnId: col.unstarted, points: 1, toCycle },
    ]);
    expect(report.addedIssues.map((i) => i.id)).toEqual([late.id]);

    // The next cycle has not started: it holds the moved issues, but no report yet.
    const upcoming = (await asOwner.cycles({ cycleId: next.id }).report.get()).data!;
    expect(upcoming.days).toEqual([]);
    expect(upcoming.summary.scope).toEqual(count(0, 0));
    expect(upcoming.addedIssues).toEqual([]);

    const velocity = (await project(asOwner).cycles.velocity.get()).data!;
    expect(velocity.cycles).toHaveLength(1);
    expect(velocity.cycles[0]).toMatchObject({
      id: sprint.id,
      name: 'Sprint 1',
      planned: report.summary.planned,
      added: report.summary.added,
      completed: report.summary.completed,
      completedPlanned: count(1, 3),
      movedOn: report.summary.movedOn,
    });

    const groups = (await project(asOwner).cycles.groups.get({ query: {} })).data!;
    expect(groups.find((g) => g.key === 'completed')!.items).toMatchObject([
      { id: sprint.id, movedOn: 2 },
    ]);
  });

  it('leaves out an issue moved to another project after the cycle ended', async () => {
    const { asOwner, col } = await setup();
    const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
    const sprint = await createCycle(asOwner, 'Sprint 1', day(-2), day(4));
    const label = (await project(asOwner).labels.post({ name: 'Bug' })).data!;
    const base = { cycleId: sprint.id };
    const kept = await createIssue(asOwner, col.started, { ...base, estimatePoints: 1 });
    const moved = await createIssue(asOwner, col.started, {
      ...base,
      estimatePoints: 2,
      labelIds: [label.id],
    });
    await planOnFirstDay(day(-2), [kept.id, moved.id]);
    expect((await asOwner.cycles({ cycleId: sprint.id }).finish.post()).status).toBe(200);
    const move = await asOwner.issues({ issueId: moved.id }).move.post({ projectId: ops.id });
    expect(move.status).toBe(200);

    const report = (await asOwner.cycles({ cycleId: sprint.id }).report.get()).data!;
    expect(report.summary).toMatchObject({
      scope: count(1, 1),
      planned: count(1, 1),
      started: count(1, 1),
      movedOn: count(0, 0),
    });
    expect(report.days.at(-1)?.scope).toEqual(count(1, 1));
    expect(report.people).toEqual([{ userId: null, total: count(1, 1), completed: count(0, 0) }]);
    expect(report.labels).toEqual([]);
    expect(report.workload.map((w) => w.points)).toEqual([1]);
  });

  // New York changes its clocks on these dates. The planning window ends at UTC midnight.
  for (const start of ['2024-03-10', '2024-11-03']) {
    it(`counts only the first UTC day as planned on ${start}`, async () => {
      const { asOwner, col } = await setup();
      const sprint = await createCycle(asOwner, 'Sprint', start, day(1));
      const base = { cycleId: sprint.id };
      const planned = await createIssue(asOwner, col.unstarted, base);
      const added = await createIssue(asOwner, col.unstarted, base);
      const midnight = Date.parse(start) + 86_400_000;
      for (const [issue, time] of [
        [planned, midnight - 1],
        [added, midnight],
      ] as const) {
        await db
          .update(issueCycle)
          .set({ enteredAt: new Date(time) })
          .where(eq(issueCycle.issueId, issue.id));
      }

      const report = (await asOwner.cycles({ cycleId: sprint.id }).report.get()).data!;
      expect(report.summary.planned).toEqual(count(1, 0));
      expect(report.addedIssues.map((i) => i.id)).toEqual([added.id]);
    });
  }

  it('keeps the last 730 days of a very long cycle', async () => {
    const { asOwner } = await setup();
    const long = await createCycle(asOwner, 'Long', '0001-01-01', '1999-12-31');
    const report = (await asOwner.cycles({ cycleId: long.id }).report.get()).data!;
    expect(report.days).toHaveLength(730);
    expect(dayOf(report.days[0].date)).toBe('1998-01-01');
    expect(dayOf(report.days.at(-1)!.date)).toBe('1999-12-31');
  });

  it('404s on an unknown cycle', async () => {
    const { asOwner } = await setup();
    expect((await asOwner.cycles({ cycleId: 999999 }).report.get()).status).toBe(404);
  });

  it('denies a non-member', async () => {
    const { asOwner } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(0), day(6));
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await outsider.cycles({ cycleId: sprint.id }).report.get()).status).toBe(403);
    expect((await project(outsider).cycles.velocity.get()).status).toBe(403);
  });

  it('is closed while the project has cycles turned off', async () => {
    const { asOwner } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(0), day(6));
    await project(asOwner).settings.patch({ features: { cycles: false } });
    expect((await asOwner.cycles({ cycleId: sprint.id }).report.get()).status).toBe(403);
  });

  it('refuses a cycle id that is not a number', async () => {
    const { asOwner } = await setup();
    expect((await asOwner.cycles({ cycleId: 'abc' }).report.get()).status).toBe(400);
  });
});

describe('cycle velocity', () => {
  beforeEach(async () => {
    await resetDb();
  });

  async function cycles(api: Api) {
    await createCycle(api, 'Cycle 1', day(-40), day(-34));
    await createCycle(api, 'Cycle 2', day(-30), day(-24));
    await createCycle(api, 'Cycle 3', day(-20), day(-14));
    await createCycle(api, 'Running', day(-2), day(4));
    await createCycle(api, 'Upcoming', day(10), day(16));
  }

  const velocity = (api: Api, count?: number) =>
    project(api).cycles.velocity.get({ query: count === undefined ? {} : { count } });

  it('keeps late completions out of the completed plan', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint', day(-2), day(4));
    const body = { cycleId: sprint.id, estimatePoints: 2 };
    const first = await createIssue(asOwner, col.started, body);
    const second = await createIssue(asOwner, col.unstarted, body);
    await planOnFirstDay(day(-2), [first.id, second.id]);
    for (let i = 0; i < 3; i++) await createIssue(asOwner, col.completed, body);
    expect((await asOwner.cycles({ cycleId: sprint.id }).finish.post()).status).toBe(200);

    expect((await velocity(asOwner)).data!.cycles[0]).toMatchObject({
      planned: count(2, 4),
      completed: count(3, 6),
      completedPlanned: count(0, 0),
    });
  });

  it('lists the finished cycles oldest first', async () => {
    const { asOwner } = await setup();
    await cycles(asOwner);
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    await asOwner
      .projects({ projectKey: 'OPS' })
      .cycles.post({ name: 'Elsewhere', startDate: day(-10), endDate: day(-5) });

    const res = await velocity(asOwner);
    expect(res.status).toBe(200);
    expect(res.data!.cycles.map((c) => c.name)).toEqual(['Cycle 1', 'Cycle 2', 'Cycle 3']);
    expect(res.data!.cycles[0]).toMatchObject({
      planned: count(0, 0),
      added: count(0, 0),
      completed: count(0, 0),
      completedPlanned: count(0, 0),
      movedOn: count(0, 0),
    });
    expect(dayOf(res.data!.cycles[0].startDate)).toBe(day(-40));
  });

  it('keeps the last `count` cycles', async () => {
    const { asOwner } = await setup();
    await cycles(asOwner);
    const res = await velocity(asOwner, 2);
    expect(res.data!.cycles.map((c) => c.name)).toEqual(['Cycle 2', 'Cycle 3']);
    expect((await velocity(asOwner, 1)).data!.cycles.map((c) => c.name)).toEqual(['Cycle 3']);
  });

  it('takes a count from 1 to 24', async () => {
    const { asOwner } = await setup();
    expect((await velocity(asOwner, 24)).status).toBe(200);
    expect((await velocity(asOwner, 0)).status).toBe(400);
    expect((await velocity(asOwner, 25)).status).toBe(400);
  });

  it('returns no cycles when none has finished', async () => {
    const { asOwner } = await setup();
    await createCycle(asOwner, 'Running', day(-2), day(4));
    expect((await velocity(asOwner)).data).toEqual({ cycles: [] });
  });
});
