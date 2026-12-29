import { beforeEach, describe, expect, it } from 'bun:test';
import { cycle, db, issue, project } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { blockedBy } from '#tests/helpers/locks';
import { rollOverCycles } from '../../rollover';
import type { CycleSettings } from '../../settings';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const sprint = (name: string, start = -10) => ({ name, startDate: day(start), endDate: day(7) });
const defaults: CycleSettings = {
  parallel: false,
  defaultCycleId: null,
  rollover: 'all',
  columnIds: [],
  states: [],
};

async function setup() {
  const api = authedApi((await signUpTestUser()).cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const mkt = api.projects({ projectKey: 'MKT' });
  const { project: owner, columns } = (await mkt.get()).data!;
  const todo = columns.find((c) => c.stateType === 'unstarted')!.id;
  const started = columns.find((c) => c.stateType === 'started')!.id;
  const team = api.teams({ teamId: owner.teamId });
  const configure = async (settings: Partial<CycleSettings>) => {
    expect((await mkt['cycle-settings'].put({ ...defaults, ...settings })).status).toBe(200);
  };
  const create = async (name = 'Sprint', start?: number) =>
    (await mkt.cycles.post(sprint(name, start))).data!.id;
  const task = async (cycleId: number, columnId = todo) =>
    (await mkt.issues.post({ title: 'Task', columnId, cycleId })).data!.id;
  const cycleOf = async (issueId: number) => (await api.issues({ issueId }).get()).data!.cycle?.id;
  const end = async (cycleId: number) => {
    expect((await api.cycles({ cycleId }).patch({ endDate: day(-1) })).status).toBe(200);
    // The worker skips cycles created after their end, such as historical imports.
    await db
      .update(cycle)
      .set({ createdAt: new Date(day(-10)) })
      .where(eq(cycle.id, cycleId));
  };
  return { api, owner, mkt, team, configure, todo, started, create, task, cycleOf, end };
}

describe('cycle rollover settings', () => {
  beforeEach(resetDb);

  it('leaves work in place when off and never replays it after enabling rollover', async () => {
    const { mkt, configure, create, task, cycleOf, end } = await setup();
    await configure({ rollover: 'none' });
    const source = await create();
    const id = await task(source);
    await end(source);
    expect(await rollOverCycles()).toBe(1);
    await configure({ rollover: 'all' });
    expect(await rollOverCycles()).toBe(0);
    expect(await cycleOf(id)).toBe(source);
    expect((await mkt.cycles.get()).data).toMatchObject([
      { status: 'completed', progress: { total: 1, completed: 0 } },
    ]);
  });

  it('selects individual project columns even when they share a state type', async () => {
    const { mkt, configure, started, create, task, cycleOf, end } = await setup();
    const qa = (await mkt.columns.post({ name: 'QA', stateType: 'started' })).data!.id;
    await configure({ rollover: 'selected', columnIds: [started] });
    const source = await create();
    const move = await task(source, started);
    const stay = await task(source, qa);
    await end(source);
    const next = await create('Next', 1);
    expect(await rollOverCycles()).toBe(1);
    expect(await cycleOf(move)).toBe(next);
    expect(await cycleOf(stay)).toBe(source);
  });

  it('rechecks the selected column if a concurrent edit moves the issue out of scope', async () => {
    const { configure, started, create, task, cycleOf, end, todo } = await setup();
    await configure({ rollover: 'selected', columnIds: [todo] });
    const source = await create();
    const id = await task(source);
    await end(source);
    await create('Next', 1);
    let rollover!: Promise<number>;
    await db.transaction(async (tx) => {
      await tx.update(issue).set({ columnId: started }).where(eq(issue.id, id));
      rollover = rollOverCycles();
      expect(await blockedBy(tx, null)).not.toBeNull();
    });
    expect(await rollover).toBe(1);
    expect(await cycleOf(id)).toBe(source);
  });

  it('matches team states across projects with different column IDs', async () => {
    const { api, team, task, started, cycleOf, end } = await setup();
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const ops = api.projects({ projectKey: 'OPS' });
    const columnId = (await ops.get()).data!.columns.find((c) => c.stateType === 'unstarted')!.id;
    const cycleId = (await team['cycle-mode'].put({ teamCycles: true, firstCycle: sprint('Team') }))
      .data!.cycle!.id;
    const saved = await team['cycle-settings'].put({
      ...defaults,
      rollover: 'selected',
      states: ['unstarted'],
    });
    expect(saved.status).toBe(200);
    const first = await task(cycleId);
    const second = (await ops.issues.post({ title: 'Ops', columnId, cycleId })).data!.id;
    const stay = await task(cycleId, started);
    await end(cycleId);
    expect(await rollOverCycles()).toBe(1);
    const next = (await ops.cycles.get()).data!.find((c) => c.id !== cycleId)!.id;
    expect(await cycleOf(first)).toBe(next);
    expect(await cycleOf(second)).toBe(next);
    expect(await cycleOf(stay)).toBe(cycleId);
  });

  for (const explicit of [true, false]) {
    it(`prefers the ${explicit ? 'chosen' : 'latest'} active cycle over a future cycle`, async () => {
      const { configure, create, task, cycleOf, end } = await setup();
      await configure({ parallel: true });
      const source = await create();
      const id = await task(source);
      const qa = await create('QA', -5);
      const dev = await create('Development', -3);
      await create('Future', 2);
      if (explicit) await configure({ parallel: true, defaultCycleId: qa });
      await end(source);
      expect(await rollOverCycles()).toBe(1);
      expect(await cycleOf(id)).toBe(explicit ? qa : dev);
    });
  }

  it('uses the remaining active cycle if parallel cycles were turned off after the end', async () => {
    const { configure, create, task, cycleOf, end } = await setup();
    await configure({ parallel: true });
    const source = await create();
    const id = await task(source);
    const active = await create('Development', -3);

    await end(source);
    await configure({ parallel: false });
    expect(await rollOverCycles()).toBe(1);
    expect(await cycleOf(id)).toBe(active);
  });

  it('creates one successor when two parallel cycles end together', async () => {
    const { mkt, configure, create, task, cycleOf, end } = await setup();
    await configure({ parallel: true });
    const first = await create('A');
    const second = await create('B');
    const a = await task(first);
    const b = await task(second);
    await end(first);
    await end(second);
    await Promise.all([rollOverCycles(), rollOverCycles()]);
    // Another replica may still hold the owner when the first pass picks the second cycle.
    await rollOverCycles();
    const active = (await mkt.cycles.get()).data!.filter((c) => c.status === 'active');
    expect(active).toHaveLength(1);
    expect(await cycleOf(a)).toBe(active[0]!.id);
    expect(await cycleOf(b)).toBe(active[0]!.id);
  });

  it('retries a busy owner without creating a second successor', async () => {
    const { mkt, owner, create, task, cycleOf, end } = await setup();
    const source = await create();
    const id = await task(source);
    await end(source);
    await db.transaction(async (tx) => {
      await tx
        .select({ id: project.id })
        .from(project)
        .where(eq(project.id, owner.id))
        .for('update');
      expect(await rollOverCycles()).toBe(0);
    });
    expect(await cycleOf(id)).toBe(source);
    expect(await rollOverCycles()).toBe(1);
    expect((await mkt.cycles.get()).data).toHaveLength(2);
    expect(await cycleOf(id)).not.toBe(source);
  });
});
