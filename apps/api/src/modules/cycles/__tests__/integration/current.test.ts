import { beforeEach, describe, expect, it } from 'bun:test';
import { db, appSetting } from '@repo/db';
import { eq } from 'drizzle-orm';
import { getIssues } from '#modules/issues/service';
import { applyFilters } from '#modules/views/filters';
import { authedApi, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { teamCycleKey } from '../../settings';

const settings = {
  parallel: true,
  rollover: 'all' as const,
  defaultCycleId: null,
  columnIds: [],
  states: [],
};
function date(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function setup() {
  const api = authedApi((await signUpTestUser()).cookie);
  await createProject(api, { key: 'MKT', name: 'Marketing' });
  const project = api.projects({ projectKey: 'MKT' });
  const {
    project: { teamId, id },
    columns,
  } = (await project.get()).data!;
  return { api, project, teamId, id, team: api.teams({ teamId }), columns };
}

describe('cycle planning settings', () => {
  beforeEach(resetDb);

  it('keeps both cycles active and resolves the current one in the board, picker and shared filters', async () => {
    const { api, project, id, columns } = await setup();
    const policy = project['cycle-settings'];
    expect((await policy.get()).data).toEqual({ ...settings, parallel: false });
    expect((await policy.put(settings)).status).toBe(200);
    async function create(name: string, start: number) {
      const { data } = await project.cycles.post({
        name,
        startDate: date(start),
        endDate: date(4),
      });
      const cycleId = data!.id;
      const task = await project.issues.post({ columnId: columns[0].id, title: name, cycleId });
      return { cycleId, issueId: task.data!.id };
    }
    const a = await create('QA', -5),
      b = await create('Build', -1);
    const options = async () => (await project.cycles.options.get()).data!;
    expect(await options()).toMatchObject([{ current: false }, { current: true }]);
    const before = (await project.issues.board.get()).data!.boardRev;
    expect((await policy.put({ ...settings, defaultCycleId: a.cycleId })).status).toBe(200);
    expect((await project.issues.board.get()).data!.boardRev).not.toBe(before);
    expect(await options()).toMatchObject([{ current: true }, { current: false }]);
    const boards = await api.projects['work-items'].get({ query: { ids: String(id) } });
    expect(boards.data![0].plannedCycles).toMatchObject([{ current: true }, { current: false }]);
    const issues = await getIssues([a.issueId, b.issueId]);
    const shown = (value: string | number) =>
      applyFilters(
        issues,
        { conditions: [{ id: 'c', field: 'cycle', op: 'is', values: [value] }] },
        [],
      ).map((i) => i.id);
    expect(shown('status:active')).toEqual([a.issueId]);
    expect(shown(b.cycleId)).toEqual([b.issueId]);
    await api.cycles({ cycleId: a.cycleId }).finish.post();
    expect(await options()).toMatchObject([{ id: b.cycleId, current: true }]);
  });

  it('uses the preferred team cycle across project views and clears the policy on deletion', async () => {
    const { team, teamId, project } = await setup();
    const enabled = await team['cycle-mode'].put({
      teamCycles: true,
      firstCycle: { name: 'QA', startDate: date(-2), endDate: date(2) },
    });
    const qa = enabled.data!.cycle!;
    expect((await team['cycle-settings'].put({ ...settings, defaultCycleId: qa.id })).status).toBe(
      200,
    );
    expect(
      (await team.cycles.post({ name: 'Dev', startDate: date(0), endDate: date(7) })).status,
    ).toBe(201);
    expect((await project.cycles.get()).data).toMatchObject([
      { parallel: true, current: true },
      { parallel: true, current: false },
    ]);
    await project.delete();
    expect((await team.delete()).status).toBe(204);
    expect(await db.$count(appSetting, eq(appSetting.key, teamCycleKey(teamId)))).toBe(0);
  });

  it('rejects closed, missing and foreign columns, empty selections and team states for a project', async () => {
    const { api, project, columns } = await setup();
    await createProject(api, { key: 'OPS', name: 'Ops' });
    const other = (await api.projects({ projectKey: 'OPS' }).get()).data!.columns;
    const policy = project['cycle-settings'];
    const selected = { ...settings, rollover: 'selected' as const };
    for (const columnIds of [
      [],
      [columns.find((c) => c.stateType === 'completed')!.id],
      [other[0].id],
      [2147483647],
    ]) {
      expect((await policy.put({ ...selected, columnIds })).status).toBe(400);
    }
    expect((await policy.put({ ...selected, states: ['started'] })).status).toBe(400);
    expect((await policy.put({ ...settings, columnIds: [columns[0].id] })).status).toBe(400);
  });
});
