import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { cycle, db, issue as issues } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { blockedBy } from '#tests/helpers/locks';
import { nextCycleName, rollOverCycles } from '../../rollover';

// When a cycle ends on its dates, its unfinished issues move on to the next cycle of its
// project or team, which is created when there is none.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  await createProject(api, { key: 'OPS', name: 'Operations' });
  const mkt = (await api.projects({ projectKey: 'MKT' }).get()).data!;
  const ops = (await api.projects({ projectKey: 'OPS' }).get()).data!;
  const column = (view: typeof mkt, stateType: string) =>
    view.columns.find((c) => c.stateType === stateType)!.id;
  return {
    api,
    teamId: mkt.project.teamId,
    mkt: {
      todo: column(mkt, 'unstarted'),
      done: column(mkt, 'completed'),
      canceled: column(mkt, 'canceled'),
    },
    ops: { id: ops.project.id, todo: column(ops, 'unstarted') },
  };
}

async function issue(api: Api, projectKey: string, columnId: number, cycleId: number) {
  return (await api.projects({ projectKey }).issues.post({ title: 'Task', columnId, cycleId }))
    .data!;
}

const date = (offset: number) => new Date(`${day(offset)}T00:00:00Z`);

const cycleOf = async (api: Api, issueId: number) =>
  (await api.issues({ issueId }).get()).data!.cycle?.id ?? null;

// A running cycle that then ended yesterday, as if it had been planned that way: an
// ended cycle takes no issues, so they are added while it runs.
async function endYesterday(api: Api, id: number) {
  expect((await api.cycles({ cycleId: id }).patch({ endDate: day(-1) })).status).toBe(200);
  await db
    .update(cycle)
    .set({ createdAt: new Date(`${day(-10)}T00:00:00Z`) })
    .where(eq(cycle.id, id));
}

async function projectCycle(api: Api, name: string, start: number, end: number) {
  return (
    await api
      .projects({ projectKey: 'MKT' })
      .cycles.post({ name, startDate: day(start), endDate: day(end) })
  ).data!;
}

describe('cycle rollover', () => {
  beforeEach(resetDb);
  afterEach(clearLimits);

  it('moves the unfinished issues to the next cycle', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const open = await issue(api, 'MKT', mkt.todo, ended.id);
    const done = await issue(api, 'MKT', mkt.done, ended.id);
    await endYesterday(api, ended.id);
    const next = await projectCycle(api, 'Sprint 2', 2, 8);

    expect(await rollOverCycles()).toBe(1);
    expect(await cycleOf(api, open.id)).toBe(next.id);
    expect(await cycleOf(api, done.id)).toBe(ended.id);
    const feed = (await api.issues({ issueId: open.id }).feed.get({ query: {} })).data!.items;
    expect(feed.find((item) => item.action === 'cycle')).toMatchObject({
      actorName: 'Auto-rollover',
      payload: { to: { value: 'Sprint 2' } },
    });

    expect(await rollOverCycles()).toBe(0);
  });

  it('rechecks cycle membership and open status after waiting for a lock', async () => {
    const { api, mkt, ops } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const task = () => issue(api, 'MKT', mkt.todo, ended.id);
    const removed = await task();
    const completed = await task();
    const canceled = await task();
    const moved = await task();
    const archived = await task();
    const open = await task();
    await endYesterday(api, ended.id);
    const next = await projectCycle(api, 'Sprint 2', 2, 8);

    let rollover!: Promise<number>;
    await db.transaction(async (tx) => {
      await tx
        .select({ id: issues.id })
        .from(issues)
        .where(eq(issues.id, removed.id))
        .for('update');
      rollover = rollOverCycles();
      expect(await blockedBy(tx, null)).not.toBeNull();
      const move = await api.issues({ issueId: moved.id }).move.post({ projectId: ops.id });
      expect(move.status).toBe(200);
      await tx.update(issues).set({ columnId: mkt.canceled }).where(eq(issues.id, canceled.id));
      await tx.update(issues).set({ cycleId: null }).where(eq(issues.id, removed.id));
      await tx.update(issues).set({ columnId: mkt.done }).where(eq(issues.id, completed.id));
      await tx.update(issues).set({ archivedAt: new Date() }).where(eq(issues.id, archived.id));
    });

    expect(await rollover).toBe(1);
    expect(await cycleOf(api, open.id)).toBe(next.id);
    for (const [task, expected] of [
      [removed, null],
      [moved, null],
      [completed, ended.id],
      [canceled, ended.id],
      [archived, ended.id],
    ] as const) {
      expect(await cycleOf(api, task.id)).toBe(expected);
      const feed = (await api.issues({ issueId: task.id }).feed.get({ query: {} })).data!.items;
      expect(
        feed.some((item) => item.action === 'cycle' && item.actorName === 'Auto-rollover'),
      ).toBe(false);
    }
  });

  it('keeps no request waiting, and refuses a change of the mode, while it runs', async () => {
    const { api, teamId, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const open = await issue(api, 'MKT', mkt.todo, ended.id);
    await endYesterday(api, ended.id);
    const toTeamCycles = () =>
      api.teams({ teamId })['cycle-mode'].put({
        teamCycles: true,
        firstCycle: { name: 'Team 1', startDate: day(0), endDate: day(6) },
      });

    let rollover!: Promise<number>;
    await db.transaction(async (tx) => {
      await tx.select({ id: issues.id }).from(issues).where(eq(issues.id, open.id)).for('update');
      rollover = rollOverCycles();
      expect(await blockedBy(tx, null)).not.toBeNull();

      const renamed = await api.cycles({ cycleId: ended.id }).patch({ name: 'Renamed' });
      expect(renamed.status).toBe(200);
      expect((await toTeamCycles()).status).toBe(409);
      expect(await rollOverCycles()).toBe(0);
    });

    expect(await rollover).toBe(1);
    expect((await toTeamCycles()).data).toMatchObject({ teamCycles: true, moved: 1 });
  });

  it('transfers and counts only issues still open in the source cycle after a concurrent edit', async () => {
    const { api, mkt } = await setup();
    const source = await projectCycle(api, 'Sprint 1', -4, 3);
    const target = await projectCycle(api, 'Sprint 2', 4, 10);
    const task = () => issue(api, 'MKT', mkt.todo, source.id);
    const done = await task();
    const removed = await task();
    const moved = await task();
    const open = await task();

    const transfer = () =>
      api.cycles({ cycleId: source.id }).transfer.post({ targetCycleId: target.id });
    let pending!: ReturnType<typeof transfer>;
    await db.transaction(async (tx) => {
      await tx.update(issues).set({ columnId: mkt.done }).where(eq(issues.id, done.id));
      await tx.update(issues).set({ cycleId: null }).where(eq(issues.id, removed.id));
      await tx.update(issues).set({ cycleId: target.id }).where(eq(issues.id, moved.id));
      pending = transfer();
      expect(await blockedBy(tx, null)).not.toBeNull();
    });

    const result = await pending;
    expect(await cycleOf(api, done.id)).toBe(source.id);
    expect(await cycleOf(api, removed.id)).toBeNull();
    expect(await cycleOf(api, moved.id)).toBe(target.id);
    expect(await cycleOf(api, open.id)).toBe(target.id);
    expect(result.data).toEqual({ moved: 1 });
  });

  it('leaves the cycle unchanged when an issue is trashed during rollover', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const { id } = await issue(api, 'MKT', mkt.todo, ended.id);
    await endYesterday(api, ended.id);
    await projectCycle(api, 'Sprint 2', 2, 8);

    let rollover!: Promise<number>;
    await db.transaction(async (tx) => {
      await tx.update(issues).set({ deletedAt: new Date() }).where(eq(issues.id, id));
      rollover = rollOverCycles();
      expect(await blockedBy(tx, null)).not.toBeNull();
    });

    expect(await rollover).toBe(1);
    const restored = await api
      .projects({ projectKey: 'MKT' })
      .trash({ kind: 'issue' })({ id: String(id) })
      .restore.post();
    expect(restored.status).toBe(200);
    expect(await cycleOf(api, id)).toBe(ended.id);
    const feed = (await api.issues({ issueId: id }).feed.get({ query: {} })).data!.items;
    expect(feed.some((item) => item.action === 'cycle' && item.actorName === 'Auto-rollover')).toBe(
      false,
    );
  });

  it('waits while the workspace limits block cycles', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const open = await issue(api, 'MKT', mkt.todo, ended.id);
    await endYesterday(api, ended.id);

    setLimits({ blockedFeatures: ['cycles'] });
    expect(await rollOverCycles()).toBe(0);
    expect(await cycleOf(api, open.id)).toBe(ended.id);
    expect(await db.$count(cycle)).toBe(1);

    clearLimits();
    expect(await rollOverCycles()).toBe(1);
    expect(await cycleOf(api, open.id)).not.toBe(ended.id);
  });

  it('creates the next cycle of the same length when there is none', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 7', -13, 3);
    const open = await issue(api, 'MKT', mkt.todo, ended.id);
    await endYesterday(api, ended.id);

    await rollOverCycles();
    const created = (await api.projects({ projectKey: 'MKT' }).cycles.get()).data!.find(
      (c) => c.id !== ended.id,
    )!;
    expect(created).toMatchObject({
      name: 'Sprint 8',
      startDate: date(0),
      endDate: date(12),
      status: 'active',
    });
    expect(await cycleOf(api, open.id)).toBe(created.id);
  });

  it('creates nothing when every issue is finished', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    await issue(api, 'MKT', mkt.done, ended.id);
    await endYesterday(api, ended.id);

    expect(await rollOverCycles()).toBe(1);
    expect((await api.projects({ projectKey: 'MKT' }).cycles.get()).data).toHaveLength(1);
  });

  it('leaves a cycle finished early to whoever finished it', async () => {
    const { api, mkt } = await setup();
    const running = await projectCycle(api, 'Sprint 1', -10, 3);
    const open = await issue(api, 'MKT', mkt.todo, running.id);
    await api.cycles({ cycleId: running.id }).finish.post();
    // Its planned end has passed since.
    await db
      .update(cycle)
      .set({ endDate: day(-1), createdAt: new Date(`${day(-10)}T00:00:00Z`) })
      .where(eq(cycle.id, running.id));

    expect(await rollOverCycles()).toBe(0);
    expect(await cycleOf(api, open.id)).toBe(running.id);
  });

  it('leaves a cycle created after its end, such as an imported one', async () => {
    const { api, mkt } = await setup();
    const ended = await projectCycle(api, 'Sprint 1', -10, 3);
    const open = await issue(api, 'MKT', mkt.todo, ended.id);
    await api.cycles({ cycleId: ended.id }).patch({ endDate: day(-1) });

    expect(await rollOverCycles()).toBe(0);
    expect(await cycleOf(api, open.id)).toBe(ended.id);
  });

  it('moves the issues of every project of a team cycle', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = (
      await api.teams({ teamId })['cycle-mode'].put({
        teamCycles: true,
        firstCycle: { name: 'Team 1', startDate: day(-10), endDate: day(3) },
      })
    ).data!.cycle!;
    const fromMkt = await issue(api, 'MKT', mkt.todo, first.id);
    const fromOps = await issue(api, 'OPS', ops.todo, first.id);
    await endYesterday(api, first.id);

    await rollOverCycles();
    const created = (await api.projects({ projectKey: 'OPS' }).cycles.get()).data!.find(
      (c) => c.id !== first.id,
    )!;
    expect(created.name).toBe('Team 2');
    expect(await cycleOf(api, fromMkt.id)).toBe(created.id);
    expect(await cycleOf(api, fromOps.id)).toBe(created.id);
  });

  it('numbers the next cycle after the last one', () => {
    expect(nextCycleName('Sprint 12')).toBe('Sprint 13');
    expect(nextCycleName('Q3 W4')).toBe('Q3 W5');
    expect(nextCycleName('Launch')).toBe('Launch 2');
    expect(nextCycleName('Sprint 7  ')).toBe('Sprint 8');
  });

  it('numbers a long name in linear time', () => {
    const started = performance.now();
    expect(nextCycleName(`${'1'.repeat(200_000)}x`)).toEndWith('x 2');
    expect(performance.now() - started).toBeLessThan(500);
  });
});
