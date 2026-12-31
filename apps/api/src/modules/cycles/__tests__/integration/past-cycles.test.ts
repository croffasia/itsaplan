import { beforeEach, describe, expect, it } from 'bun:test';
import { db, issueCycle } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { rollOverCycles } from '../../rollover';

// A cycle created after its end date is a record of past work loaded afterwards: it takes
// issues, its report counts them from its start, and it is never rolled over.

function day(offset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

const count = (issues: number) => ({ issues, points: 0 });

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const view = (await api.projects({ projectKey: 'MKT' }).get()).data!;
  const column = (stateType: string) => view.columns.find((c) => c.stateType === stateType)!.id;
  return {
    api,
    teamId: view.project.teamId,
    todo: column('unstarted'),
    started: column('started'),
    done: column('completed'),
  };
}

async function pastCycle(api: Api, name: string, start: number, end: number) {
  const res = await api
    .projects({ projectKey: 'MKT' })
    .cycles.post({ name, startDate: day(start), endDate: day(end) });
  expect(res.status).toBe(201);
  return res.data!;
}

async function issue(api: Api, columnId: number, cycleId?: number) {
  const res = await api
    .projects({ projectKey: 'MKT' })
    .issues.post({ title: 'Task', columnId, cycleId });
  expect(res.status).toBe(201);
  return res.data!;
}

const patch = async (api: Api, issueId: number, body: Record<string, unknown>) =>
  expect((await api.issues({ issueId }).patch(body)).status).toBe(200);

const report = async (api: Api, cycleId: number) =>
  (await api.cycles({ cycleId }).report.get()).data!;

describe('past cycles', () => {
  beforeEach(resetDb);

  it('counts the issues added to it from its start, in the column they have', async () => {
    const { api, todo, done } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    const open = await issue(api, todo, past.id);
    await issue(api, done, past.id);
    const patched = await issue(api, todo);
    await patch(api, patched.id, { columnId: done, cycleId: past.id });

    const { summary, days, addedIssues } = await report(api, past.id);
    expect(summary).toMatchObject({
      scope: count(3),
      planned: count(3),
      added: count(0),
      completed: count(2),
      movedOn: count(0),
    });
    expect(addedIssues).toEqual([]);
    expect(days).toHaveLength(7);
    expect(days.at(0)).toMatchObject({ scope: count(3), completed: count(2) });
    expect(days.at(-1)).toMatchObject({ scope: count(3), completed: count(2) });

    expect(await rollOverCycles()).toBe(0);
    expect((await api.issues({ issueId: open.id }).get()).data!.cycle).toMatchObject({
      id: past.id,
      status: 'completed',
    });
  });

  it('records an issue carried from one past cycle to the next', async () => {
    const { api, todo, done } = await setup();
    const first = await pastCycle(api, 'Sprint 1', -21, -15);
    const second = await pastCycle(api, 'Sprint 2', -14, -8);
    const carried = await issue(api, todo, first.id);
    await patch(api, carried.id, { columnId: done, cycleId: second.id });

    expect((await report(api, first.id)).summary).toMatchObject({
      scope: count(1),
      completed: count(0),
      movedOn: count(1),
    });
    expect((await report(api, second.id)).summary).toMatchObject({
      scope: count(1),
      planned: count(1),
      completed: count(1),
      movedOn: count(0),
    });
    const history = (await api.issues({ issueId: carried.id }).cycles.get()).data!;
    expect(history.map((c) => c.name)).toEqual(['Sprint 1', 'Sprint 2']);
  });

  it('counts an issue taken off and added again once', async () => {
    const { api, todo, done } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    const task = await issue(api, todo, past.id);
    await patch(api, task.id, { cycleId: null });
    await patch(api, task.id, { columnId: done });
    await patch(api, task.id, { cycleId: past.id });

    expect((await report(api, past.id)).summary).toMatchObject({
      scope: count(1),
      completed: count(1),
    });
  });

  it('leaves the history of the issue as it is', async () => {
    const { api, started, done } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    const task = await issue(api, started, past.id);
    await patch(api, task.id, { columnId: done });

    const read = (await api.issues({ issueId: task.id }).get()).data!;
    const timeline = (await api.issues({ issueId: task.id }).timeline.get()).data!;
    expect(timeline).toHaveLength(2);
    expect(timeline[0]!.from).toEqual(read.createdAt);
    // Its report keeps the column the issue joined it in.
    expect((await report(api, past.id)).summary).toMatchObject({
      started: count(1),
      completed: count(0),
    });
  });

  it('forgets an issue taken off it', async () => {
    const { api, todo, done } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    await issue(api, done, past.id);
    const mistaken = await issue(api, todo, past.id);
    await patch(api, mistaken.id, { cycleId: null });

    expect((await report(api, past.id)).summary).toMatchObject({
      scope: count(1),
      movedOn: count(0),
    });
  });

  it('counts an issue that came back from the next cycle once', async () => {
    const { api, todo } = await setup();
    const first = await pastCycle(api, 'Sprint 1', -21, -15);
    const second = await pastCycle(api, 'Sprint 2', -14, -8);
    const task = await issue(api, todo, first.id);
    await patch(api, task.id, { cycleId: second.id });
    await patch(api, task.id, { cycleId: first.id });

    expect((await report(api, first.id)).summary).toMatchObject({
      scope: count(1),
      movedOn: count(0),
    });
  });

  it('keeps the issues on a running cycle cut to end before it was created', async () => {
    const { api, todo } = await setup();
    const running = await pastCycle(api, 'Sprint 1', -14, 5);
    const removed = await issue(api, todo, running.id);
    await patch(api, removed.id, { cycleId: null });
    const kept = await issue(api, todo, running.id);
    await patch(api, kept.id, { cycleId: null });
    await patch(api, kept.id, { cycleId: running.id });
    await api.cycles({ cycleId: running.id }).patch({ endDate: day(-8) });

    const inScope = async () => (await report(api, running.id)).summary.scope;
    expect(await inScope()).toEqual(count(1));
    await patch(api, removed.id, { cycleId: running.id });
    expect(await inScope()).toEqual(count(2));
  });

  it('keeps an issue taken off a cycle after the day it is then cut to', async () => {
    const { api, todo } = await setup();
    const running = await pastCycle(api, 'Sprint 1', -14, 5);
    const task = await issue(api, todo, running.id);
    await db
      .update(issueCycle)
      .set({ enteredAt: new Date(day(-14)) })
      .where(eq(issueCycle.issueId, task.id));
    await patch(api, task.id, { cycleId: null });
    await api.cycles({ cycleId: running.id }).patch({ endDate: day(-8) });

    expect((await report(api, running.id)).days.at(-1)!.scope).toEqual(count(1));
  });

  it('takes an issue two requests add at once', async () => {
    const { api, todo } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    const task = await issue(api, todo);
    await Promise.all([1, 2, 3, 4].map(() => patch(api, task.id, { cycleId: past.id })));

    const { summary, days } = await report(api, past.id);
    expect(summary.scope).toEqual(count(1));
    expect(days.at(-1)!.scope).toEqual(count(1));
  });

  it('works for the first dates a cycle can have', async () => {
    const { api, teamId, todo, done } = await setup();
    await api.teams({ teamId }).timezone.put({ timezone: 'Europe/Berlin' });
    const past = (await api
      .projects({ projectKey: 'MKT' })
      .cycles.post({ name: 'Sprint 1', startDate: '0001-01-01', endDate: '0001-01-02' }))!.data!;
    const next = await pastCycle(api, 'Sprint 2', -14, -8);
    await issue(api, done, past.id);
    const carried = await issue(api, todo, past.id);
    await patch(api, carried.id, { cycleId: next.id });

    expect((await report(api, past.id)).summary).toMatchObject({
      planned: count(2),
      completed: count(1),
      movedOn: count(1),
    });
    expect((await api.projects({ projectKey: 'MKT' }).issues.get({ query: {} })).status).toBe(200);
  });

  it('still refuses dates that overlap another cycle', async () => {
    const { api } = await setup();
    await pastCycle(api, 'Sprint 1', -14, -8);
    const res = await api
      .projects({ projectKey: 'MKT' })
      .cycles.post({ name: 'Sprint 2', startDate: day(-8), endDate: day(-2) });
    expect(res.status).toBe(400);
  });

  it('works for a team cycle', async () => {
    const { api, teamId, todo } = await setup();
    await api.teams({ teamId })['cycle-mode'].put({
      teamCycles: true,
      firstCycle: { name: 'Now', startDate: day(0), endDate: day(6) },
    });
    const past = (await api
      .teams({ teamId })
      .cycles.post({ name: 'Sprint 1', startDate: day(-14), endDate: day(-8) }))!.data!;
    await issue(api, todo, past.id);

    expect((await report(api, past.id)).summary).toMatchObject({
      planned: count(1),
      completed: count(0),
    });
    expect(await rollOverCycles()).toBe(0);
  });

  it('ignores trashed issues in past cycle reports and counts them again after restore', async () => {
    const { api, todo, done } = await setup();
    const past = await pastCycle(api, 'Sprint 1', -14, -8);
    await issue(api, done, past.id);
    const trashed = await issue(api, todo, past.id);
    expect((await api.issues({ issueId: trashed.id }).delete()).status).toBe(204);

    const whileTrashed = await report(api, past.id);
    expect(whileTrashed.summary).toMatchObject({
      scope: count(1),
      planned: count(1),
      completed: count(1),
    });
    expect(whileTrashed.days.at(-1)).toMatchObject({ scope: count(1), completed: count(1) });

    const restored = await api
      .projects({ projectKey: 'MKT' })
      .trash({ kind: 'issue' })({ id: String(trashed.id) })
      .restore.post();
    expect(restored.status).toBe(200);
    expect((await report(api, past.id)).summary).toMatchObject({
      scope: count(2),
      planned: count(2),
      completed: count(1),
    });
  });
});
