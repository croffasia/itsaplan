import { beforeEach, describe, expect, it } from 'bun:test';
import { db, issueCycle, issueStatus } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

// The time parts of the cycle report: time in columns, waiting issues, workload and
// logged time; and the cycle's capacity, the same workload before it starts.

const DAY_MS = 24 * 60 * 60 * 1000;

function day(offset: number): string {
  return new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);
}

const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
const dayStart = (offset: number) => new Date(`${day(offset)}T00:00:00Z`);

const project = (api: Api) => api.projects({ projectKey: 'MKT' });

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const review = (await project(asOwner).columns.post({ name: 'In Review', stateType: 'started' }))
    .data!;
  const columns = (await project(asOwner).get()).data!.columns;
  const of = (stateType: string) => columns.find((c) => c.stateType === stateType)!.id;
  const col = {
    todo: of('unstarted'),
    progress: of('started'),
    review: review.id,
    done: of('completed'),
  };
  return { owner, asOwner, col };
}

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

// No route moves an issue through columns in the past, so its stretches are written
// directly: each [column, state type, entered], the last one still open.
async function stretches(issueId: number, list: [number, string, Date][]) {
  await db.delete(issueStatus).where(eq(issueStatus.issueId, issueId));
  await db.insert(issueStatus).values(
    list.map(([columnId, stateType, enteredAt], k) => ({
      issueId,
      columnId,
      stateType,
      enteredAt,
      leftAt: list[k + 1]?.[2] ?? null,
    })),
  );
}

// A finished cycle takes no issues through the API, so an issue is put on it directly,
// from the first hour of its first day.
async function onPastCycle(issueId: number, past: { id: number; startDate: unknown }) {
  const start = new Date(past.startDate as string).toISOString().slice(0, 10);
  await db
    .insert(issueCycle)
    .values({ issueId, cycleId: past.id, enteredAt: new Date(`${start}T01:00:00Z`) });
}

async function report(api: Api, cycleId: number) {
  const res = await api.cycles({ cycleId }).report.get();
  if (!res.data) throw new Error(`report failed with status ${res.status}`);
  return res.data;
}

async function joinMkt(asOwner: Api) {
  const member = await signUpTestUser({ name: 'Member' });
  const invite = await project(asOwner).invites.post({ email: member.email, role: 'member' });
  await authedApi(member.cookie).invites({ token: invite.data!.token }).accept.post();
  return member;
}

describe('cycle report time parts', () => {
  beforeEach(resetDb);

  it('averages the time in each started column of the cycle', async () => {
    const { asOwner, col } = await setup();
    const past = await createCycle(asOwner, 'Sprint 1', day(-20), day(-14));
    const sprint = await createCycle(asOwner, 'Sprint 2', day(-6), day(7));
    const onSprint = { cycleId: sprint.id };

    // 2 days in progress, 1 in review: done 3 days after it started.
    const a = await createIssue(asOwner, col.done, onSprint);
    await stretches(a.id, [
      [col.todo, 'unstarted', ago(6)],
      [col.progress, 'started', ago(5)],
      [col.review, 'started', ago(3)],
      [col.done, 'completed', ago(2)],
    ]);
    // 1 day in progress, 3 in review: done 4 days after it started.
    const b = await createIssue(asOwner, col.done, onSprint);
    await stretches(b.id, [
      [col.progress, 'started', ago(5)],
      [col.review, 'started', ago(4)],
      [col.done, 'completed', ago(1)],
    ]);
    // Done without passing a started column: it has no cycle time and is not measured.
    const skipped = await createIssue(asOwner, col.done, onSprint);
    await stretches(skipped.id, [
      [col.todo, 'unstarted', ago(4)],
      [col.done, 'completed', ago(3)],
    ]);
    const reviewing = await createIssue(asOwner, col.review, onSprint);
    await stretches(reviewing.id, [
      [col.progress, 'started', ago(4)],
      [col.review, 'started', ago(2)],
    ]);
    const doing = await createIssue(asOwner, col.progress, onSprint);
    await stretches(doing.id, [[col.progress, 'started', ago(1)]]);
    await createIssue(asOwner, col.todo, onSprint);
    // Off the cycle: none of its time counts.
    const elsewhere = await createIssue(asOwner, col.done);
    await stretches(elsewhere.id, [
      [col.progress, 'started', ago(30)],
      [col.done, 'completed', ago(1)],
    ]);

    // A finished cycle is read at its end: one day in progress, then done.
    const g = await createIssue(asOwner, col.done);
    await onPastCycle(g.id, past);
    await stretches(g.id, [
      [col.progress, 'started', dayStart(-19)],
      [col.done, 'completed', dayStart(-18)],
    ]);
    // Still in review when it ended, done only later: not measured there.
    const late = await createIssue(asOwner, col.done);
    await onPastCycle(late.id, past);
    await stretches(late.id, [
      [col.review, 'started', dayStart(-17)],
      [col.done, 'completed', dayStart(-10)],
    ]);

    const res = await report(asOwner, sprint.id);
    const times = res.timeInColumns;
    expect(times.cycleTimeDays).toBeCloseTo(3.5, 6);
    expect(times.columns.map((c) => [c.columnId, c.name])).toEqual([
      [col.progress, 'In Progress'],
      [col.review, 'In Review'],
    ]);
    expect(times.columns[0]!.days).toBeCloseTo(1.5, 6);
    expect(times.columns[1]!.days).toBeCloseTo(2, 6);

    expect(res.waiting.map((w) => [w.id, w.columnId, w.columnName])).toEqual([
      [reviewing.id, col.review, 'In Review'],
      [doing.id, col.progress, 'In Progress'],
    ]);
    expect(res.waiting[0]).toMatchObject({
      projectKey: 'MKT',
      sequenceNumber: reviewing.sequenceNumber,
      title: 'Task',
    });
    expect(res.waiting[0]!.days).toBeCloseTo(2, 2);
    expect(res.waiting[1]!.days).toBeCloseTo(1, 2);

    const before = (await report(asOwner, past.id)).timeInColumns;
    expect(before.cycleTimeDays).toBeCloseTo(1, 6);
    expect(before.columns).toEqual([{ columnId: col.progress, name: 'In Progress', days: 1 }]);
  });

  it('measures a closing from the first completed column, not a later one', async () => {
    const { asOwner, col } = await setup();
    const released = (
      await project(asOwner).columns.post({ name: 'Released', stateType: 'completed' })
    ).data!;
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const one = await createIssue(asOwner, col.done, { cycleId: sprint.id });
    await stretches(one.id, [
      [col.progress, 'started', ago(5)],
      [col.review, 'started', ago(3)],
      [col.done, 'completed', ago(2)],
      [released.id, 'completed', ago(1)],
    ]);

    const times = (await report(asOwner, sprint.id)).timeInColumns;
    expect(times.cycleTimeDays).toBeCloseTo(3, 6);
    expect(times.columns.map((c) => [c.columnId, c.days])).toEqual([
      [col.progress, expect.closeTo(2, 6)],
      [col.review, expect.closeTo(1, 6)],
    ]);
  });

  it('measures a reopened issue by its last run', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const one = await createIssue(asOwner, col.done, { cycleId: sprint.id });
    await stretches(one.id, [
      [col.progress, 'started', ago(10)],
      [col.done, 'completed', ago(8)],
      [col.todo, 'unstarted', ago(6)],
      [col.progress, 'started', ago(4)],
      [col.review, 'started', ago(3)],
      [col.done, 'completed', ago(2)],
    ]);

    const times = (await report(asOwner, sprint.id)).timeInColumns;
    expect(times.cycleTimeDays).toBeCloseTo(2, 6);
    expect(times.columns.map((c) => [c.columnId, c.days])).toEqual([
      [col.progress, expect.closeTo(1, 6)],
      [col.review, expect.closeTo(1, 6)],
    ]);
  });

  it("lists only the project's columns for an issue moved in from another project", async () => {
    const { asOwner, col } = await setup();
    await createProject(asOwner, { key: 'OPS', name: 'Operations' });
    const opsColumns = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns;
    const opsProgress = opsColumns.find((c) => c.stateType === 'started')!.id;
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const one = await createIssue(asOwner, col.done, { cycleId: sprint.id });
    await stretches(one.id, [
      [opsProgress, 'started', ago(5)],
      [col.progress, 'started', ago(3)],
      [col.done, 'completed', ago(2)],
    ]);

    const times = (await report(asOwner, sprint.id)).timeInColumns;
    expect(times.columns.map((c) => [c.columnId, c.days])).toEqual([
      [col.progress, expect.closeTo(1, 6)],
    ]);
  });

  it('lists the 5 issues waiting longest', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const ids: number[] = [];
    for (const days of [6, 5, 4, 3, 2, 1]) {
      const one = await createIssue(asOwner, col.progress, { cycleId: sprint.id });
      await stretches(one.id, [[col.progress, 'started', ago(days)]]);
      ids.push(one.id);
    }

    const res = await report(asOwner, sprint.id);
    expect(res.waiting.map((w) => w.id)).toEqual(ids.slice(0, 5));
  });

  it('lists no waiting issues on a finished cycle', async () => {
    const { asOwner, col } = await setup();
    const sprint = await createCycle(asOwner, 'Sprint 1', day(-20), day(-14));
    const open = await createIssue(asOwner, col.progress);
    await onPastCycle(open.id, sprint);
    await stretches(open.id, [[col.progress, 'started', dayStart(-15)]]);

    const res = await report(asOwner, sprint.id);
    expect(res.waiting).toEqual([]);
    expect(res.timeInColumns).toEqual({ cycleTimeDays: null, columns: [] });
  });

  it('compares the workload with what the last 3 finished cycles with work completed', async () => {
    const { owner, asOwner, col } = await setup();
    const member = await joinMkt(asOwner);
    const past = [
      await createCycle(asOwner, 'Cycle 0', day(-62), day(-56)),
      await createCycle(asOwner, 'Cycle 1', day(-48), day(-42)),
      await createCycle(asOwner, 'Cycle 2', day(-34), day(-28)),
      await createCycle(asOwner, 'Cycle 3', day(-20), day(-14)),
    ];
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const mine = { assigneeUserId: owner.userId };

    await createIssue(asOwner, col.todo, {
      ...mine,
      cycleId: sprint.id,
      estimatePoints: 5,
      estimateMinutes: 120,
    });
    await createIssue(asOwner, col.done, {
      ...mine,
      cycleId: sprint.id,
      estimatePoints: 3,
      estimateMinutes: 60,
    });
    await createIssue(asOwner, col.todo, {
      assigneeUserId: member.userId,
      cycleId: sprint.id,
      estimatePoints: 2,
    });
    await createIssue(asOwner, col.todo, { cycleId: sprint.id, estimatePoints: 1 });

    // Older than the last 3: left out. Cycle 2 had nothing of the owner's: not averaged.
    const before = [
      [past[0]!, 100, 1000],
      [past[1]!, 4, 60],
      [past[3]!, 6, 120],
    ] as const;
    for (const [cycle, estimatePoints, estimateMinutes] of before) {
      const one = await createIssue(asOwner, col.done, {
        ...mine,
        estimatePoints,
        estimateMinutes,
      });
      await onPastCycle(one.id, cycle);
      const start = new Date(cycle.startDate as unknown as string).toISOString().slice(0, 10);
      await stretches(one.id, [[col.done, 'completed', new Date(`${start}T02:00:00Z`)]]);
    }
    // Left open at its end: not completed, so not counted.
    const open = await createIssue(asOwner, col.todo, { ...mine, estimatePoints: 50 });
    await onPastCycle(open.id, past[3]!);

    const res = await report(asOwner, sprint.id);
    expect(res.workload).toEqual([
      {
        userId: owner.userId,
        points: 8,
        estimateMinutes: 180,
        usualPoints: 5,
        usualEstimateMinutes: 90,
      },
      {
        userId: member.userId,
        points: 2,
        estimateMinutes: 0,
        usualPoints: null,
        usualEstimateMinutes: null,
      },
      {
        userId: null,
        points: 1,
        estimateMinutes: 0,
        usualPoints: null,
        usualEstimateMinutes: null,
      },
    ]);
  });

  it("sums the time logged on each assignee's issues against their estimate", async () => {
    const { owner, asOwner, col } = await setup();
    const member = await joinMkt(asOwner);
    const sprint = await createCycle(asOwner, 'Sprint', day(-6), day(7));
    const base = { cycleId: sprint.id };
    const ownerIssue = await createIssue(asOwner, col.progress, {
      ...base,
      assigneeUserId: owner.userId,
      estimateMinutes: 120,
    });
    const memberIssue = await createIssue(asOwner, col.progress, {
      ...base,
      assigneeUserId: member.userId,
      estimateMinutes: 60,
    });
    const unassigned = await createIssue(asOwner, col.todo, { ...base, estimateMinutes: 30 });
    const elsewhere = await createIssue(asOwner, col.progress);

    const log = (api: Api, issueId: number, minutes: number, spentOn: string) =>
      api.issues({ issueId }).worklogs.post({ minutes, spentOn });
    const asMember = authedApi(member.cookie);
    await log(asOwner, ownerIssue.id, 90, day(-3));
    // Before the cycle started.
    await log(asOwner, ownerIssue.id, 30, day(-7));
    await log(asMember, ownerIssue.id, 45, day(-1));
    await log(asMember, memberIssue.id, 15, day(0));
    await log(asOwner, unassigned.id, 20, day(-2));
    await log(asOwner, elsewhere.id, 500, day(-2));

    const res = await report(asOwner, sprint.id);
    expect(res.logged).toEqual({
      people: [
        { userId: owner.userId, loggedMinutes: 135, estimateMinutes: 120 },
        { userId: member.userId, loggedMinutes: 15, estimateMinutes: 60 },
        { userId: null, loggedMinutes: 20, estimateMinutes: 30 },
      ],
      total: { loggedMinutes: 170, estimateMinutes: 210 },
    });
  });
});

describe('cycle capacity', () => {
  beforeEach(resetDb);

  // A past issue, completed from its cycle's first day unless `open`.
  async function pastIssue(
    asOwner: Api,
    col: { todo: number; done: number },
    cycle: { id: number; startDate: unknown },
    body: Record<string, unknown>,
    open = false,
  ) {
    const one = await createIssue(asOwner, open ? col.todo : col.done, body);
    await onPastCycle(one.id, cycle);
    if (!open) {
      const start = new Date(cycle.startDate as string).toISOString().slice(0, 10);
      await stretches(one.id, [[col.done, 'completed', new Date(`${start}T02:00:00Z`)]]);
    }
  }

  it('sets what a cycle holds against what the finished cycles before it completed', async () => {
    const { owner, asOwner, col } = await setup();
    const member = await joinMkt(asOwner);
    const first = await createCycle(asOwner, 'Cycle 1', day(-20), day(-14));
    const second = await createCycle(asOwner, 'Cycle 2', day(-13), day(-7));
    const next = await createCycle(asOwner, 'Cycle 3', day(1), day(14));
    const mine = { assigneeUserId: owner.userId };
    const theirs = { assigneeUserId: member.userId };

    await pastIssue(asOwner, col, first, { ...mine, estimatePoints: 4, estimateMinutes: 60 });
    await pastIssue(asOwner, col, first, { ...theirs, estimatePoints: 2, estimateMinutes: 30 });
    await pastIssue(asOwner, col, first, { ...mine, estimatePoints: 10 }, true);
    await pastIssue(asOwner, col, second, { ...mine, estimatePoints: 6, estimateMinutes: 120 });

    const plan = { cycleId: next.id };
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

    const res = await asOwner.cycles({ cycleId: next.id }).capacity.get();
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      cycles: 2,
      planned: { issues: 4, points: 11, minutes: 180 },
      usual: { issues: 1.5, points: 6, minutes: 105 },
      people: [
        {
          userId: owner.userId,
          planned: { issues: 2, points: 8, minutes: 180 },
          usual: { issues: 1, points: 5, minutes: 90 },
        },
        {
          userId: member.userId,
          planned: { issues: 1, points: 2, minutes: 0 },
          usual: { issues: 1, points: 2, minutes: 30 },
        },
        { userId: null, planned: { issues: 1, points: 1, minutes: 0 }, usual: null },
      ],
    });
  });

  it('marks the upcoming cycles in the list that hold more than usual', async () => {
    const { asOwner, col } = await setup();
    const first = await createCycle(asOwner, 'Cycle 1', day(-20), day(-14));
    const heavy = await createCycle(asOwner, 'Cycle 2', day(1), day(7));
    const light = await createCycle(asOwner, 'Cycle 3', day(8), day(14));
    await pastIssue(asOwner, col, first, {});
    await pastIssue(asOwner, col, first, {});
    for (let i = 0; i < 3; i++) await createIssue(asOwner, col.todo, { cycleId: heavy.id });
    await createIssue(asOwner, col.todo, { cycleId: light.id, estimatePoints: 8 });

    const upcoming = async () =>
      (await project(asOwner).cycles.groups.get({ query: {} }))
        .data!.find((g) => g.key === 'upcoming')!
        .items.map((c) => [c.name, c.overCapacity]);
    expect(await upcoming()).toEqual([
      ['Cycle 2', true],
      ['Cycle 3', false],
    ]);

    // Once the project estimates in story points, the finished cycle completed none.
    await project(asOwner).settings.estimates.patch({ time: false, points: true, logging: false });
    expect(await upcoming()).toEqual([
      ['Cycle 2', false],
      ['Cycle 3', true],
    ]);
  });

  it('has no usual before the first finished cycle', async () => {
    const { owner, asOwner, col } = await setup();
    const next = await createCycle(asOwner, 'Cycle 1', day(1), day(14));
    await createIssue(asOwner, col.todo, { cycleId: next.id, assigneeUserId: owner.userId });

    const res = await asOwner.cycles({ cycleId: next.id }).capacity.get();
    expect(res.data).toMatchObject({
      cycles: 0,
      usual: null,
      people: [{ userId: owner.userId, usual: null }],
    });
  });

  // It names assignees, as the report does.
  it('needs work item read', async () => {
    const { asOwner } = await setup();
    const next = await createCycle(asOwner, 'Cycle 1', day(1), day(14));
    const role = await createRole(asOwner, 'MKT', {
      name: 'Cycles only',
      permissions: { cycles: { read: true } },
    });
    const asMember = await addProjectMember(asOwner, 'MKT', role.data!.id);
    expect((await asMember.cycles({ cycleId: next.id }).capacity.get()).status).toBe(403);
  });
});
