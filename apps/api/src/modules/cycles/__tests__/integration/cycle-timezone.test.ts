import { beforeEach, describe, expect, it } from 'bun:test';
import { cycle, db, issueCycle } from '@repo/db';
import { eq } from 'drizzle-orm';
import { authedApi, type Api, createProject, ownWorkspaceId } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { rollOverCycles } from '../../rollover';

// The days of a team's cycles, and of its projects' cycles, start and end at midnight in the
// team's time zone. The two zones are 25 hours apart, so their dates differ at any moment.

const AHEAD = 'Pacific/Kiritimati';
const BEHIND = 'Pacific/Pago_Pago';

function dayIn(timeZone: string, offset = 0): string {
  const today = new Date().toLocaleDateString('en-CA', { timeZone });
  return new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10);
}

const dayOf = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);

async function setup() {
  const owner = await signUpTestUser({ name: 'Owner' });
  const api = authedApi(owner.cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const view = (await api.projects({ projectKey: 'MKT' }).get()).data!;
  const column = (stateType: string) => view.columns.find((c) => c.stateType === stateType)!.id;
  const teamId = view.project.teamId;
  return { api, teamId, todo: column('unstarted'), done: column('completed') };
}

const setZone = (api: Api, teamId: number, timezone: string) =>
  api.teams({ teamId }).timezone.put({ timezone });

async function projectCycle(api: Api, name: string, startDate: string, endDate: string) {
  const res = await api.projects({ projectKey: 'MKT' }).cycles.post({ name, startDate, endDate });
  expect(res.status).toBe(201);
  return res.data!;
}

const read = async (api: Api, cycleId: number) => (await api.cycles({ cycleId }).get()).data!;

const createdLongAgo = (cycleId: number) =>
  db
    .update(cycle)
    .set({ createdAt: new Date(Date.now() - 30 * 86_400_000) })
    .where(eq(cycle.id, cycleId));

describe('cycle time zone', () => {
  beforeEach(resetDb);

  it('starts a project cycle on the day the team is on', async () => {
    const { api, teamId } = await setup();
    expect((await setZone(api, teamId, AHEAD)).data).toEqual({ timezone: AHEAD });
    expect((await api.teams({ teamId }).get()).data!.timezone).toBe(AHEAD);

    const today = dayIn(AHEAD);
    const running = await projectCycle(api, 'Sprint 1', today, today);
    expect(running).toMatchObject({ status: 'active', timezone: AHEAD });
    const planned = await api
      .projects({ projectKey: 'MKT' })
      .cycles.groups.get({ query: { key: 'active' } });
    expect(planned.data![0]!.items.map((c) => c.id)).toEqual([running.id]);
  });

  it('moves the running and upcoming cycles and leaves the finished ones', async () => {
    const { api, teamId, todo } = await setup();
    await setZone(api, teamId, AHEAD);
    const past = await projectCycle(api, 'Past', dayIn(AHEAD, -9), dayIn(AHEAD, -3));
    const early = await projectCycle(api, 'Early', dayIn(AHEAD), dayIn(AHEAD));
    const issue = await api
      .projects({ projectKey: 'MKT' })
      .issues.post({ title: 'Task', columnId: todo, cycleId: early.id });
    const upcoming = await projectCycle(api, 'Next', dayIn(AHEAD, 1), dayIn(AHEAD, 5));

    expect((await setZone(api, teamId, BEHIND)).status).toBe(200);
    expect(await read(api, past.id)).toMatchObject({ timezone: AHEAD, status: 'completed' });
    expect(await read(api, early.id)).toMatchObject({ timezone: BEHIND, status: 'upcoming' });
    expect(await read(api, upcoming.id)).toMatchObject({ timezone: BEHIND, status: 'upcoming' });
    expect((await api.issues({ issueId: issue.data!.id }).get()).data!.cycle).toMatchObject({
      status: 'upcoming',
    });
  });

  it('does not turn a cycle made on its last day into a past one', async () => {
    const { api, teamId, todo } = await setup();
    await setZone(api, teamId, BEHIND);
    const last = await projectCycle(api, 'Sprint 1', dayIn(BEHIND, -7), dayIn(BEHIND));
    await api
      .projects({ projectKey: 'MKT' })
      .issues.post({ title: 'Task', columnId: todo, cycleId: last.id });
    const longer = await projectCycle(api, 'Sprint 2', dayIn(BEHIND, 1), dayIn(BEHIND, 9));

    await setZone(api, teamId, AHEAD);
    expect(await read(api, last.id)).toMatchObject({ timezone: BEHIND, status: 'active' });
    expect(await read(api, longer.id)).toMatchObject({ timezone: AHEAD });
  });

  it('applies to team cycles', async () => {
    const { api, teamId } = await setup();
    await setZone(api, teamId, AHEAD);
    const switched = await api.teams({ teamId })['cycle-mode'].put({
      teamCycles: true,
      firstCycle: { name: 'Sprint 1', startDate: dayIn(AHEAD), endDate: dayIn(AHEAD) },
    });
    expect(switched.data!.cycle).toMatchObject({ timezone: AHEAD, status: 'active' });

    await setZone(api, teamId, BEHIND);
    expect(await read(api, switched.data!.cycle!.id)).toMatchObject({
      timezone: BEHIND,
      status: 'upcoming',
    });
  });

  it("rolls over at the team's midnight into a cycle from its today", async () => {
    const { api, teamId, todo } = await setup();
    await setZone(api, teamId, AHEAD);
    const running = await projectCycle(api, 'Sprint 1', dayIn(AHEAD, -7), dayIn(AHEAD));
    const issue = await api
      .projects({ projectKey: 'MKT' })
      .issues.post({ title: 'Task', columnId: todo, cycleId: running.id });
    await createdLongAgo(running.id);
    expect(await rollOverCycles()).toBe(0);

    await api.cycles({ cycleId: running.id }).patch({ endDate: dayIn(AHEAD, -1) });
    expect(await rollOverCycles()).toBe(1);
    const next = (await api.issues({ issueId: issue.data!.id }).get()).data!.cycle!;
    expect(next).toMatchObject({ name: 'Sprint 2', status: 'active' });
    expect(dayOf((await read(api, next.id)).startDate)).toBe(dayIn(AHEAD));
  });

  it('starts the next cycle after the ended one when the team moved to an earlier day', async () => {
    const { api, teamId, todo } = await setup();
    await setZone(api, teamId, AHEAD);
    const ended = await projectCycle(api, 'Sprint 1', dayIn(AHEAD, -7), dayIn(AHEAD));
    const issue = await api
      .projects({ projectKey: 'MKT' })
      .issues.post({ title: 'Task', columnId: todo, cycleId: ended.id });
    await api.cycles({ cycleId: ended.id }).patch({ endDate: dayIn(AHEAD, -1) });
    await createdLongAgo(ended.id);
    await setZone(api, teamId, BEHIND);

    expect(await rollOverCycles()).toBe(1);
    const next = (await api.issues({ issueId: issue.data!.id }).get()).data!.cycle!;
    expect(dayOf((await read(api, next.id)).startDate)).toBe(dayIn(AHEAD));
  });

  // New York is UTC-5 until 8 March 2026, when the day has 23 hours, and UTC-4 after it.
  it("counts the report's days in the time zone, across a clock change", async () => {
    const { api, teamId, todo } = await setup();
    await setZone(api, teamId, 'America/New_York');
    const past = await projectCycle(api, 'Sprint 1', '2026-03-07', '2026-03-09');
    const addAt = async (at: string) => {
      const created = await api
        .projects({ projectKey: 'MKT' })
        .issues.post({ title: at, columnId: todo, cycleId: past.id });
      await db
        .update(issueCycle)
        .set({ enteredAt: new Date(at) })
        .where(eq(issueCycle.issueId, created.data!.id));
    };
    await addAt('2026-03-08T04:59:00Z');
    await addAt('2026-03-08T05:01:00Z');
    await addAt('2026-03-09T04:01:00Z');
    await addAt('2026-03-10T03:59:00Z');
    await addAt('2026-03-10T04:01:00Z');
    // Planned ahead, so what joined after its end is not counted.
    await db
      .update(cycle)
      .set({ createdAt: new Date('2026-03-01T12:00:00Z') })
      .where(eq(cycle.id, past.id));

    const report = (await api.cycles({ cycleId: past.id }).report.get()).data!;
    expect(report.summary).toMatchObject({
      scope: { issues: 4 },
      planned: { issues: 1 },
      added: { issues: 3 },
    });
    expect(report.days.map((d) => [dayOf(d.date), d.scope.issues])).toEqual([
      ['2026-03-07', 1],
      ['2026-03-08', 2],
      ['2026-03-09', 4],
    ]);
  });

  it('refuses a zone it does not know, and a member', async () => {
    const { api, teamId } = await setup();
    for (const timezone of ['Mars/Base', '+02:00', '']) {
      expect((await setZone(api, teamId, timezone)).status).toBe(400);
    }
    const member = await addProjectMember(api, 'MKT');
    expect((await setZone(member, teamId, AHEAD)).status).toBe(403);
    expect((await api.teams({ teamId }).get()).data!.timezone).toBe('UTC');
  });
});

describe('time zone of a new team', () => {
  beforeEach(resetDb);

  it("is the one of its creator's account", async () => {
    const { api } = await setup();
    await api.account.preferences.patch({ timezone: 'Europe/Berlin' });
    const created = await api.teams.post({
      name: 'Ops',
      slug: 'ops-team',
      workspaceId: await ownWorkspaceId(api),
    });
    expect(created.data!.timezone).toBe('Europe/Berlin');
  });

  it('is taken by the first team once the account has one, and then stays', async () => {
    const { api, teamId } = await setup();
    const running = await projectCycle(api, 'Sprint 1', dayIn(AHEAD), dayIn(AHEAD, 3));
    await api.account.preferences.patch({ timezone: AHEAD });
    expect((await api.teams({ teamId }).get()).data!.timezone).toBe(AHEAD);
    expect(await read(api, running.id)).toMatchObject({ timezone: AHEAD, status: 'active' });

    await api.account.preferences.patch({ timezone: 'Europe/Berlin' });
    expect((await api.teams({ teamId }).get()).data!.timezone).toBe(AHEAD);
  });
});
