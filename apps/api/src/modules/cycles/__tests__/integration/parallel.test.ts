import { beforeEach, describe, expect, it } from 'bun:test';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';

function day(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function sprint(name: string, start: number, end: number) {
  return { name, startDate: day(start), endDate: day(end) };
}

async function setup() {
  const api = authedApi((await signUpTestUser()).cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const project = api.projects({ projectKey: 'MKT' });
  const teamId = (await project.get()).data!.project.teamId;
  return { api, project, teamId, team: api.teams({ teamId }) };
}

const parallel = {
  parallel: true,
  defaultCycleId: null,
  rollover: 'all' as const,
  columnIds: [],
  states: [],
};

describe('parallel cycles', () => {
  beforeEach(resetDb);

  for (const scope of ['project', 'team']) {
    it(`rejects a stale ${scope} settings form without restoring automatic rollover`, async () => {
      const { project, team } = await setup();
      if (scope === 'team') {
        const mode = await team['cycle-mode'].put({
          teamCycles: true,
          firstCycle: sprint('Team', 0, 7),
        });
        expect(mode.status).toBe(200);
      }
      const settings = (scope === 'team' ? team : project)['cycle-settings'];
      const expected = (await settings.get()).data!;
      const off = { ...expected, rollover: 'none' as const };
      expect((await settings.put({ ...off, expected })).status).toBe(200);
      expect((await settings.put({ ...parallel, expected })).status).toBe(409);
      expect((await settings.get()).data).toEqual(off);
      const changed = await settings.put({ ...off, parallel: true, expected: off });
      expect(changed.status).toBe(200);
      expect(changed.data).toEqual({ ...off, parallel: true });
    });
  }

  it('serializes concurrent creates when overlap is off', async () => {
    const { project } = await setup();
    const responses = await Promise.all([
      project.cycles.post(sprint('A', -1, 7)),
      project.cycles.post(sprint('B', 0, 8)),
    ]);
    expect(responses.map((res) => res.status).sort()).toEqual([201, 400]);
    expect((await project.cycles.get()).data).toHaveLength(1);
  });

  it('permits overlapping dates for one project without relaxing date rules', async () => {
    const { api, project } = await setup();
    expect((await project['cycle-settings'].put(parallel)).status).toBe(200);
    const first = (await project.cycles.post(sprint('QA', -5, 1))).data!;
    const second = await project.cycles.post(sprint('Development', -1, 5));
    expect(second.status).toBe(201);
    expect(second.data).toMatchObject({ parallel: true, current: true });
    expect((await project.cycles.get()).data).toMatchObject([
      { name: 'QA', status: 'active' },
      { name: 'Development', status: 'active' },
    ]);
    const qa = api.cycles({ cycleId: first.id });
    const extended = await qa.patch({ endDate: day(3) });
    expect(extended.status).toBe(200);
    expect(extended.data).toMatchObject({ parallel: true, current: false });
    expect((await qa.patch({ startDate: day(-6) })).status).toBe(400);
    expect((await project.cycles.post(sprint('Invalid', 3, 1))).status).toBe(400);
    expect((await qa.finish.post()).status).toBe(200);
    expect((await qa.patch({ endDate: day(4) })).status).toBe(400);

    await createProject(api, { key: 'OPS', name: 'Operations' });
    const other = api.projects({ projectKey: 'OPS' }).cycles;
    expect((await other.post(sprint('A', 0, 6))).status).toBe(201);
    expect((await other.post(sprint('B', 4, 10))).status).toBe(400);
  });

  it('requires cycle edit in a project and team management for team settings', async () => {
    const { api, team, teamId } = await setup();
    const reader = await createRole(api, 'MKT', {
      name: 'Observer',
      permissions: { work_items: { read: true }, cycles: { read: true } },
    });
    const editor = await createRole(api, 'MKT', {
      name: 'Planner',
      permissions: {
        work_items: { read: true },
        cycles: { read: true, create: true, edit: true },
        team_cycles: { create: true, edit: true },
      },
    });
    const observer = await addProjectMember(api, 'MKT', reader.data!.id);
    const planner = await addProjectMember(api, 'MKT', editor.data!.id);
    const read = observer.projects({ projectKey: 'MKT' })['cycle-settings'];
    const write = planner.projects({ projectKey: 'MKT' })['cycle-settings'];
    expect((await read.get()).data).toEqual({ ...parallel, parallel: false });
    expect((await read.put(parallel)).status).toBe(403);
    expect((await write.put(parallel)).status).toBe(200);
    expect((await read.get()).data).toEqual(parallel);
    const enable = await team['cycle-mode'].put({
      teamCycles: true,
      firstCycle: sprint('Team', 0, 7),
    });
    expect(enable.status).toBe(200);
    const settings = planner.teams({ teamId })['cycle-settings'];
    expect((await settings.get()).status).toBe(200);
    expect((await settings.put(parallel)).status).toBe(403);
    const outsider = authedApi((await signUpTestUser()).cookie);
    expect((await outsider.teams({ teamId })['cycle-settings'].get()).status).toBe(404);
    expect((await outsider.projects({ projectKey: 'MKT' })['cycle-settings'].get()).status).toBe(
      403,
    );
  });

  it('only accepts an active default cycle of the same owner in parallel mode', async () => {
    const { api, project } = await setup();
    await createProject(api, { key: 'OPS', name: 'Operations' });
    const other = api.projects({ projectKey: 'OPS' });
    const foreign = (await other.cycles.post(sprint('Other', 0, 7))).data!;
    const current = (await project.cycles.post(sprint('Active', 0, 7))).data!;
    const future = (await project.cycles.post(sprint('Future', 8, 15))).data!;
    const settings = project['cycle-settings'];
    const select = { ...parallel, defaultCycleId: current.id };
    expect((await settings.put({ ...select, parallel: false })).status).toBe(400);
    for (const cycle of [foreign, future]) {
      expect((await settings.put({ ...parallel, defaultCycleId: cycle.id })).status).toBe(400);
    }
    expect((await settings.put(select)).status).toBe(200);
    expect((await settings.get()).data).toEqual(select);
    expect((await api.cycles({ cycleId: current.id }).finish.post()).status).toBe(200);
    expect((await settings.put(select)).status).toBe(400);
  });

  it('can turn off parallel cycles after resolving active and future overlaps', async () => {
    const { api, project, team } = await setup();
    const settings = project['cycle-settings'];
    const single = { ...parallel, parallel: false };
    expect((await team['cycle-settings'].put(parallel)).status).toBe(409);
    expect((await settings.put(parallel)).status).toBe(200);
    const first = (await project.cycles.post(sprint('One', -3, 2))).data!;
    await project.cycles.post(sprint('Two', 0, 4));
    expect((await settings.put(single)).status).toBe(409);
    expect((await settings.get()).data).toEqual(parallel);
    expect((await api.cycles({ cycleId: first.id }).finish.post()).status).toBe(200);
    const later = (await project.cycles.post(sprint('Three', 4, 10))).data!;
    expect((await settings.put(single)).status).toBe(409);
    expect((await api.cycles({ cycleId: later.id }).patch({ startDate: day(5) })).status).toBe(200);
    expect((await settings.put(single)).status).toBe(200);
    expect((await project.cycles.post(sprint('Overlap', 6, 8))).status).toBe(400);
  });

  it('keeps an existing overlap in history when extending the remaining cycle', async () => {
    const { api, project } = await setup();
    const settings = project['cycle-settings'];
    await settings.put(parallel);
    await project.cycles.post(sprint('Finished', -10, -1));
    const active = (await project.cycles.post(sprint('Active', -3, 4))).data!;
    await project.cycles.post(sprint('Next', 8, 12));
    expect((await settings.put({ ...parallel, parallel: false })).status).toBe(200);
    const running = api.cycles({ cycleId: active.id });
    expect((await running.patch({ endDate: day(7) })).status).toBe(200);
    expect((await running.patch({ endDate: day(8) })).status).toBe(400);
    expect((await project.cycles.post(sprint('Historical', -12, -8))).status).toBe(400);
  });

  it('cannot turn off parallel cycles and commit an overlapping create concurrently', async () => {
    const { project } = await setup();
    const settings = project['cycle-settings'];
    expect((await settings.put(parallel)).status).toBe(200);
    expect((await project.cycles.post(sprint('Current', 0, 7))).status).toBe(201);
    const [created, disabled] = await Promise.all([
      project.cycles.post(sprint('Other', 2, 9)),
      settings.put({ ...parallel, parallel: false }),
    ]);
    expect([
      [201, 409],
      [400, 200],
    ]).toContainEqual([created.status, disabled.status]);
    expect((await settings.get()).data?.parallel).toBe(created.status === 201);
  });

  it('starts the next team cycle only for the selected source and closes both on mode change', async () => {
    const { api, project, team } = await setup();
    const enabled = await team['cycle-mode'].put({
      teamCycles: true,
      firstCycle: sprint('QA', -5, 1),
    });
    const qa = enabled.data!.cycle!;
    expect((await project['cycle-settings'].put(parallel)).status).toBe(409);
    expect((await team['cycle-settings'].put(parallel)).status).toBe(200);
    const current = (await team.cycles.post(sprint('Development', 0, 7))).data!;
    const next = (await team.cycles.post(sprint('Next', 5, 12))).data!;
    const start = await api.cycles({ cycleId: current.id })['start-next'].post();
    expect(start.data?.cycle).toMatchObject({
      id: next.id,
      startDate: new Date(day(0)),
      status: 'active',
    });
    expect((await api.cycles({ cycleId: current.id }).get()).data?.status).toBe('completed');
    expect((await api.cycles({ cycleId: qa.id }).get()).data?.status).toBe('active');
    expect((await team['cycle-mode'].get()).data?.finishing).toBe(2);
    expect((await team['cycle-mode'].put({ teamCycles: false })).status).toBe(200);
    for (const cycleId of [qa.id, next.id]) {
      expect((await api.cycles({ cycleId }).get()).data?.status).toBe('completed');
    }
  });
});
