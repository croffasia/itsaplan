import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { cycle, db, team as teamTable } from '@repo/db';
import { eq, sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { clearLimits, setLimits } from '#tests/helpers/limits';
import { addProjectMember } from '#tests/helpers/members';
import { createRole } from '#tests/helpers/roles';
import { rollOverCycles } from '../../rollover';

// A team plans either in team cycles, which take issues of any of its projects, or in
// cycles of each project. Its owners and managers switch the mode; the switch closes the
// cycles of the mode it leaves.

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
    owner,
    api,
    teamId: mkt.project.teamId,
    workspaceId: owner.workspaceId!,
    mkt: { id: mkt.project.id, todo: column(mkt, 'unstarted'), done: column(mkt, 'completed') },
    ops: { id: ops.project.id, todo: column(ops, 'unstarted') },
  };
}

function issue(api: Api, projectKey: string, columnId: number, cycleId?: number) {
  return api.projects({ projectKey }).issues.post({ title: 'Task', columnId, cycleId });
}

const sprint = (name: string, start: number, end: number) => ({
  name,
  startDate: day(start),
  endDate: day(end),
});

async function switchOn(api: Api, teamId: number, start = 0, end = 13) {
  const res = await api
    .teams({ teamId })
    ['cycle-mode'].put({ teamCycles: true, firstCycle: sprint('Sprint 1', start, end) });
  expect(res.status).toBe(200);
  return res.data!.cycle!;
}

describe('team cycles', () => {
  beforeEach(resetDb);
  afterEach(clearLimits);

  for (const scope of ['team', 'project']) {
    it(`allows only one of two overlapping ${scope} cycles created together`, async () => {
      const { api, teamId } = await setup();
      if (scope === 'team') await switchOn(api, teamId);
      const cycles =
        scope === 'team'
          ? api.teams({ teamId }).cycles
          : api.projects({ projectKey: 'MKT' }).cycles;
      const pending = await db.transaction(async (tx) => {
        await tx.select().from(teamTable).where(eq(teamTable.id, teamId)).for('update');
        const a = cycles.post(sprint('A', 14, 20));
        const b = cycles.post(sprint('B', 20, 24));
        for (let n = 0; n < 200; n++) {
          const [row] = await tx.execute(sql`
            SELECT count(*) AS waiting FROM pg_locks WHERE NOT granted AND
              (pg_backend_pid() = ANY(pg_blocking_pids(pid)) OR EXISTS (
                SELECT 1 FROM unnest(pg_blocking_pids(pid)) AS blocker
                WHERE pg_backend_pid() = ANY(pg_blocking_pids(blocker))
              ))
          `);
          if (Number(row.waiting) >= 2) return [a, b];
          await Bun.sleep(10);
        }
        throw new Error('Expected both requests to wait for the team');
      });
      const results = await Promise.all(pending);
      expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    });
  }

  it('keeps project cycles until the team switches', async () => {
    const { api, teamId } = await setup();
    const team = (await api.teams({ teamId }).get()).data!;
    expect(team.teamCycles).toBe(false);
    expect((await api.projects({ projectKey: 'MKT' }).get()).data!.project.teamCycles).toBe(false);

    const res = await api.teams({ teamId }).cycles.post(sprint('Team', 0, 6));
    expect(res.status).toBe(409);
  });

  it('needs the first team cycle to switch on', async () => {
    const { api, teamId } = await setup();
    const res = await api.teams({ teamId })['cycle-mode'].put({ teamCycles: true });
    expect(res.status).toBe(400);
  });

  it('previews what a switch changes', async () => {
    const { api, teamId, mkt } = await setup();
    const running = await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Now', -3, 3));
    await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Next', 4, 10));
    await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Past', -20, -14));
    await issue(api, 'MKT', mkt.todo, running.data!.id);
    await issue(api, 'MKT', mkt.done, running.data!.id);

    const res = await api.teams({ teamId })['cycle-mode'].get();
    expect(res.status).toBe(200);
    expect(res.data).toEqual({ teamCycles: false, finishing: 1, deleting: 1, moving: 1 });
  });

  it('refuses a first team cycle that has already ended and changes nothing', async () => {
    const { api, teamId } = await setup();
    const running = (await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Now', -3, 3)))
      .data!;
    const res = await api
      .teams({ teamId })
      ['cycle-mode'].put({ teamCycles: true, firstCycle: sprint('Old', -14, -1) });
    expect(res.status).toBe(400);
    expect((await api.teams({ teamId }).get()).data!.teamCycles).toBe(false);
    expect((await api.cycles({ cycleId: running.id }).get()).data!.status).toBe('active');
  });

  it('previews only the issues the switch moves: those of projects with cycles on', async () => {
    const { api, teamId, ops } = await setup();
    const running = (await api.projects({ projectKey: 'OPS' }).cycles.post(sprint('Now', -3, 3)))
      .data!;
    await issue(api, 'OPS', ops.todo, running.id);
    await api.projects({ projectKey: 'OPS' }).settings.patch({ features: { cycles: false } });

    const res = await api.teams({ teamId })['cycle-mode'].get();
    expect(res.data).toEqual({ teamCycles: false, finishing: 1, deleting: 0, moving: 0 });
  });

  // A cycle that ended at midnight rolls over a moment later; a switch in between takes its
  // open issues itself, so the rollover never plans them into a cycle of the mode left.
  it('switching on takes the open issues of a project cycle not rolled over yet', async () => {
    const { api, teamId, mkt } = await setup();
    const mktCycles = api.projects({ projectKey: 'MKT' }).cycles;
    const ended = (await mktCycles.post(sprint('Sprint 1', -10, 3))).data!;
    const open = (await issue(api, 'MKT', mkt.todo, ended.id)).data!;
    expect((await api.cycles({ cycleId: ended.id }).patch({ endDate: day(-1) })).status).toBe(200);
    await db
      .update(cycle)
      .set({ createdAt: new Date(`${day(-10)}T00:00:00Z`) })
      .where(eq(cycle.id, ended.id));

    const preview = await api.teams({ teamId })['cycle-mode'].get();
    expect(preview.data).toEqual({ teamCycles: false, finishing: 1, deleting: 0, moving: 1 });
    const first = await switchOn(api, teamId);
    expect((await api.issues({ issueId: open.id }).get()).data!.cycle?.id).toBe(first.id);

    expect(await rollOverCycles()).toBe(0);
    expect((await mktCycles.get()).data!.map((c) => c.id)).toEqual([ended.id, first.id]);
  });

  it('switching on closes the project cycles and moves their open issues', async () => {
    const { api, teamId, mkt } = await setup();
    const mktCycles = api.projects({ projectKey: 'MKT' }).cycles;
    const running = (await mktCycles.post(sprint('Now', -3, 3))).data!;
    const next = (await mktCycles.post(sprint('Next', 4, 10))).data!;
    const past = (await mktCycles.post(sprint('Past', -20, -14))).data!;
    const open = (await issue(api, 'MKT', mkt.todo, running.id)).data!;
    const done = (await issue(api, 'MKT', mkt.done, running.id)).data!;

    const res = await api
      .teams({ teamId })
      ['cycle-mode'].put({ teamCycles: true, firstCycle: sprint('Sprint 1', 0, 13) });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      teamCycles: true,
      moved: 1,
      cycle: { name: 'Sprint 1', teamId, projectId: null, status: 'active' },
    });
    const first = res.data!.cycle!;

    expect((await api.cycles({ cycleId: running.id }).get()).data!.status).toBe('completed');
    expect((await api.cycles({ cycleId: next.id }).get()).status).toBe(404);
    expect((await api.cycles({ cycleId: past.id }).get()).status).toBe(200);
    expect((await api.issues({ issueId: open.id }).get()).data!.cycle?.id).toBe(first.id);
    expect((await api.issues({ issueId: done.id }).get()).data!.cycle?.id).toBe(running.id);
    expect((await api.teams({ teamId }).get()).data!.teamCycles).toBe(true);
    expect((await mktCycles.post(sprint('More', 20, 26))).status).toBe(409);

    const listed = (await mktCycles.get()).data!.map((c) => c.name);
    expect(listed).toEqual(['Past', 'Now', 'Sprint 1']);
    const planned = (await mktCycles.get({ query: { status: 'planned' } })).data!;
    expect(planned.map((c) => c.id)).toEqual([first.id]);
  });

  it('takes issues of every project of the team and counts them on its page', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId);
    expect((await issue(api, 'MKT', mkt.todo, first.id)).status).toBe(201);
    expect((await issue(api, 'OPS', ops.todo, first.id)).status).toBe(201);

    expect((await api.cycles({ cycleId: first.id }).get()).data!.progress).toEqual({
      completed: 0,
      canceled: 0,
      total: 2,
      hidden: 0,
    });
    const onProject = (await api.projects({ projectKey: 'MKT' }).cycles.get()).data!;
    expect(onProject.find((c) => c.id === first.id)!.progress).toMatchObject({
      total: 2,
      hidden: 0,
    });
    const options = (await api.projects({ projectKey: 'OPS' }).cycles.options.get()).data!;
    expect(options.map((c) => c.id)).toEqual([first.id]);
  });

  it('names the project of each issue added to a team cycle in its report', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId, -3, 10);
    await issue(api, 'MKT', mkt.todo, first.id);
    await issue(api, 'OPS', ops.todo, first.id);
    const report = (await api.cycles({ cycleId: first.id }).report.get()).data!;
    expect(report.addedIssues.map((i) => i.projectKey)).toEqual(['MKT', 'OPS']);
  });

  it('refuses a cycle of another team on an issue', async () => {
    const { api, teamId } = await setup();
    const first = await switchOn(api, teamId);
    const other = authedApi((await signUpTestUser()).cookie);
    await createProject(other, { key: 'HR', name: 'People' });
    const hr = (await other.projects({ projectKey: 'HR' }).get()).data!;
    const res = await other
      .projects({ projectKey: 'HR' })
      .issues.post({ title: 'Task', columnId: hr.columns[0].id, cycleId: first.id });
    expect(res.status).toBe(400);
  });

  it('keeps team cycles of one team from overlapping', async () => {
    const { api, teamId } = await setup();
    await switchOn(api, teamId, 0, 13);
    const cycles = api.teams({ teamId }).cycles;
    expect((await cycles.post(sprint('Clash', 10, 20))).status).toBe(400);
    const next = await cycles.post(sprint('Sprint 2', 14, 27));
    expect(next.status).toBe(201);
    expect(next.data).toMatchObject({ teamId, projectId: null, status: 'upcoming' });
  });

  it('shows a member only the issues of the projects they read', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId);
    await issue(api, 'MKT', mkt.todo, first.id);
    await issue(api, 'OPS', ops.todo, first.id);
    const member = await addProjectMember(api, 'MKT');

    const seen = await member.cycles({ cycleId: first.id }).get();
    expect(seen.status).toBe(200);
    expect(seen.data!.progress).toMatchObject({ total: 1, hidden: 1 });
    const listed = (await member.projects({ projectKey: 'MKT' }).cycles.get()).data!;
    expect(listed.find((c) => c.id === first.id)!.progress).toMatchObject({
      total: 1,
      hidden: 1,
    });
    const report = await member.cycles({ cycleId: first.id }).report.get();
    expect(report.status).toBe(200);
    expect(report.data!.summary.scope.issues).toBe(1);

    const stranger = authedApi((await signUpTestUser()).cookie);
    expect((await stranger.cycles({ cycleId: first.id }).get()).status).toBe(404);
  });

  it('lets a role that grants team cycles change them, not one that grants cycles', async () => {
    const { api, teamId } = await setup();
    await switchOn(api, teamId);
    const planner = await createRole(api, 'MKT', {
      name: 'Planner',
      permissions: {
        work_items: { read: true },
        cycles: { read: true, create: true, edit: true, delete: true },
      },
    });
    const lead = await createRole(api, 'MKT', {
      name: 'Lead',
      permissions: {
        work_items: { read: true },
        cycles: { read: true },
        team_cycles: { create: true, edit: true },
      },
    });
    const asPlanner = await addProjectMember(api, 'MKT', planner.data!.id);
    const asLead = await addProjectMember(api, 'MKT', lead.data!.id);

    expect((await asPlanner.teams({ teamId }).cycles.post(sprint('No', 14, 20))).status).toBe(403);
    const created = (await asLead.teams({ teamId }).cycles.post(sprint('Yes', 14, 20))).data!;
    const rename = { name: 'Renamed' };
    expect((await asPlanner.cycles({ cycleId: created.id }).patch(rename)).status).toBe(403);
    expect((await asLead.cycles({ cycleId: created.id }).patch(rename)).status).toBe(200);
    expect((await asLead.cycles({ cycleId: created.id }).delete()).status).toBe(403);
  });

  it('lets the team managers and the workspace admins run every cycle with no role', async () => {
    const { api, teamId, workspaceId, mkt } = await setup();
    const manager = await signUpTestUser({ team: false });
    const invite = await api
      .teams({ teamId })
      .invites.post({ email: manager.email, role: 'manager' });
    const asManager = authedApi(manager.cookie);
    await asManager.invites({ token: invite.data!.token }).accept.post();

    const own = await asManager.projects({ projectKey: 'MKT' }).cycles.post(sprint('Own', 0, 6));
    expect(own.status).toBe(201);
    expect((await asManager.cycles({ cycleId: own.data!.id }).delete()).status).toBe(204);
    expect(
      (await asManager.workspaces({ workspaceId }).cycles.permissions.get()).data,
    ).toMatchObject({ createTeams: [], createProjects: [mkt.id, expect.any(Number)] });

    await switchOn(api, teamId);
    const next = await asManager.teams({ teamId }).cycles.post(sprint('Next', 14, 20));
    expect(next.status).toBe(201);
    expect(
      (await asManager.workspaces({ workspaceId }).cycles.permissions.get()).data,
    ).toMatchObject({ createTeams: [teamId], deleteTeams: [teamId], createProjects: [] });

    const admin = await signUpTestUser();
    const [adminTeam] = (await authedApi(admin.cookie).teams.get()).data!;
    await db.update(teamTable).set({ workspaceId }).where(eq(teamTable.id, adminTeam!.id));
    await api.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
    const asAdmin = authedApi(admin.cookie);
    const later = (await asAdmin.teams({ teamId }).cycles.post(sprint('Later', 21, 27))).data!;
    expect((await asAdmin.cycles({ cycleId: later.id }).delete()).status).toBe(204);
  });

  it('lets the team owners and managers and the workspace admins switch', async () => {
    const { api, teamId, workspaceId } = await setup();
    const member = await addProjectMember(api, 'MKT');
    const res = await member
      .teams({ teamId })
      ['cycle-mode'].put({ teamCycles: true, firstCycle: sprint('Sprint 1', 0, 13) });
    expect(res.status).toBe(403);
    expect((await member.teams({ teamId })['cycle-mode'].get()).status).toBe(403);

    const admin = await signUpTestUser();
    const [adminTeam] = (await authedApi(admin.cookie).teams.get()).data!;
    await db.update(teamTable).set({ workspaceId }).where(eq(teamTable.id, adminTeam!.id));
    await api.workspaces({ workspaceId }).managers.post({ userId: admin.userId });
    const asAdmin = authedApi(admin.cookie);
    expect((await asAdmin.teams({ teamId })['cycle-mode'].get()).status).toBe(200);
    await switchOn(asAdmin, teamId);
  });

  it('keeps the team cycle of an issue moved to another project of the team', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId);
    const task = (await issue(api, 'MKT', mkt.todo, first.id)).data!;

    const moved = await api.issues({ issueId: task.id }).move.post({ projectId: ops.id });
    expect(moved.status).toBe(200);
    expect(moved.data!.cycle?.id).toBe(first.id);
  });

  it('switching off finishes the team cycle and takes its open issues off it', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId, -3, 3);
    const next = (await api.teams({ teamId }).cycles.post(sprint('Sprint 2', 4, 10))).data!;
    const a = (await issue(api, 'MKT', mkt.todo, first.id)).data!;
    const b = (await issue(api, 'OPS', ops.todo, first.id)).data!;
    const done = (await issue(api, 'MKT', mkt.done, first.id)).data!;

    expect((await api.teams({ teamId })['cycle-mode'].get()).data).toEqual({
      teamCycles: true,
      finishing: 1,
      deleting: 1,
      moving: 2,
    });
    const res = await api.teams({ teamId })['cycle-mode'].put({ teamCycles: false });
    expect(res.data).toEqual({ teamCycles: false, cycle: null, moved: 2 });

    expect((await api.cycles({ cycleId: first.id }).get()).data!.status).toBe('completed');
    expect((await api.cycles({ cycleId: next.id }).get()).status).toBe(404);
    expect((await api.issues({ issueId: a.id }).get()).data!.cycle).toBeNull();
    expect((await api.issues({ issueId: b.id }).get()).data!.cycle).toBeNull();
    expect((await api.issues({ issueId: done.id }).get()).data!.cycle?.id).toBe(first.id);
    expect((await api.teams({ teamId }).cycles.post(sprint('Team', 20, 26))).status).toBe(409);
    expect(
      (await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Own', 20, 26))).status,
    ).toBe(201);
  });

  it('starts the next team cycle with the open issues of every project', async () => {
    const { api, teamId, mkt, ops } = await setup();
    const first = await switchOn(api, teamId, -3, 3);
    const next = (await api.teams({ teamId }).cycles.post(sprint('Sprint 2', 4, 10))).data!;
    await issue(api, 'MKT', mkt.todo, first.id);
    await issue(api, 'OPS', ops.todo, first.id);

    const res = await api.cycles({ cycleId: first.id })['start-next'].post();
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({ moved: 2, cycle: { id: next.id, status: 'active' } });
  });

  it('lists team and project cycles in Home', async () => {
    const { api, teamId, workspaceId } = await setup();
    await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Old', -20, -14));
    const first = await switchOn(api, teamId);
    const team = (await api.teams({ teamId }).get()).data!;

    const res = await api.workspaces({ workspaceId }).cycles.get();
    expect(res.status).toBe(200);
    expect(res.data!.map((c) => c.name)).toEqual(['Old', 'Sprint 1']);
    expect(res.data![1]).toMatchObject({
      id: first.id,
      teamId,
      teamName: team.name,
      teamRef: team.ref,
      projectKey: null,
      projectName: null,
    });
    expect(res.data![0]).toMatchObject({ projectKey: 'MKT', teamName: team.name });

    const completed = await api.workspaces({ workspaceId }).cycles.completed.get();
    expect(completed.data).toMatchObject({ total: 1, items: [{ name: 'Old' }] });
    expect((await api.workspaces({ workspaceId }).cycles.permissions.get()).data).toEqual({
      createTeams: [teamId],
      editTeams: [teamId],
      deleteTeams: [teamId],
      createProjects: [],
      editProjects: [],
      deleteProjects: [],
    });
  });

  it('lists the running cycles of Home from the one that ends first', async () => {
    const { api, teamId, workspaceId } = await setup();
    await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('Old', -20, -14));
    await switchOn(api, teamId, 0, 13);
    const design = (await api.teams.post({ name: 'Design', slug: 'design', workspaceId })).data!;
    await api.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
    await api.projects({ projectKey: 'DES' }).cycles.post(sprint('DES now', -2, 6));

    const res = await api.workspaces({ workspaceId }).cycles.groups.get({ query: {} });
    expect(res.status).toBe(200);
    expect(res.data!.map((g) => [g.key, g.items.map((c) => c.name)])).toEqual([
      ['active', ['DES now', 'Sprint 1']],
      ['upcoming', []],
      ['completed', ['Old']],
    ]);
    expect(res.data![0].items[0]).toMatchObject({ projectKey: 'DES', teamName: 'Design' });

    const narrowed = await api.workspaces({ workspaceId }).cycles.groups.get({
      query: { ids: String((await api.projects({ projectKey: 'DES' }).get()).data!.project.id) },
    });
    expect(narrowed.data![0].items.map((c) => c.name)).toEqual(['DES now']);
  });

  it('lists the projects whose own cycles a person may change under Home', async () => {
    const { api, workspaceId, mkt, ops } = await setup();
    expect((await api.workspaces({ workspaceId }).cycles.permissions.get()).data).toEqual({
      createTeams: [],
      editTeams: [],
      deleteTeams: [],
      createProjects: [mkt.id, ops.id],
      editProjects: [mkt.id, ops.id],
      deleteProjects: [mkt.id, ops.id],
    });

    const reader = await createRole(api, 'MKT', {
      name: 'Reader',
      permissions: { work_items: { read: true }, cycles: { read: true } },
    });
    const editor = await createRole(api, 'MKT', {
      name: 'Editor',
      permissions: { work_items: { read: true }, cycles: { read: true, create: true, edit: true } },
    });
    const asReader = await addProjectMember(api, 'MKT', reader.data!.id);
    const asEditor = await addProjectMember(api, 'MKT', editor.data!.id);
    expect(
      (await asReader.workspaces({ workspaceId }).cycles.permissions.get()).data,
    ).toMatchObject({ createProjects: [], editProjects: [], deleteProjects: [] });
    expect(
      (await asEditor.workspaces({ workspaceId }).cycles.permissions.get()).data,
    ).toMatchObject({ createProjects: [mkt.id], editProjects: [mkt.id], deleteProjects: [] });
  });

  it('counts finished team cycles in the velocity of each project', async () => {
    const { api, teamId, mkt } = await setup();
    await switchOn(api, teamId, 0, 13);
    const past = (await api.teams({ teamId }).cycles.post(sprint('Past', -20, -14))).data!;
    expect(past.status).toBe('completed');
    expect((await issue(api, 'MKT', mkt.todo, past.id)).status).toBe(201);

    const velocity = await api.projects({ projectKey: 'MKT' }).cycles.velocity.get();
    expect(velocity.data!.cycles.map((c) => c.id)).toEqual([past.id]);
    expect(velocity.data!.cycles[0]).toMatchObject({
      completedAt: null,
      planned: { issues: 1 },
      completed: { issues: 0 },
    });
  });

  it("counts a team's velocity over the team's projects the reader counts", async () => {
    const { api, teamId, mkt, ops } = await setup();
    const sprint1 = await switchOn(api, teamId, 0, 13);
    expect((await issue(api, 'MKT', mkt.done, sprint1.id)).status).toBe(201);
    expect((await issue(api, 'OPS', ops.todo, sprint1.id)).status).toBe(201);
    expect((await api.cycles({ cycleId: sprint1.id }).finish.post()).status).toBe(200);

    const velocity = await api.teams({ teamId }).cycles.velocity.get({ query: {} });
    expect(velocity.status).toBe(200);
    expect(velocity.data!.cycles).toHaveLength(1);
    expect(velocity.data!.cycles[0]).toMatchObject({
      id: sprint1.id,
      planned: { issues: 2 },
      completed: { issues: 1 },
      completedPlanned: { issues: 1 },
    });
    expect(velocity.data!.cycles[0]!.completedAt).toBeInstanceOf(Date);

    const member = await addProjectMember(api, 'OPS');
    const own = await member.teams({ teamId }).cycles.velocity.get({ query: {} });
    expect(own.data!.cycles[0]).toMatchObject({
      planned: { issues: 1 },
      completed: { issues: 0 },
      completedPlanned: { issues: 0 },
    });

    const stranger = authedApi((await signUpTestUser()).cookie);
    expect((await stranger.teams({ teamId }).cycles.velocity.get({ query: {} })).status).toBe(404);
  });

  it('lists the velocity of every project and team with finished cycles under Home, by team', async () => {
    const { api, teamId, workspaceId, mkt, ops } = await setup();
    await api.projects({ projectKey: 'MKT' }).cycles.post(sprint('MKT old', -30, -24));
    const sprint1 = await switchOn(api, teamId, 0, 13);
    await issue(api, 'MKT', mkt.done, sprint1.id);
    await issue(api, 'OPS', ops.todo, sprint1.id);
    await api.cycles({ cycleId: sprint1.id }).finish.post();
    const design = (await api.teams.post({ name: 'Design', slug: 'design', workspaceId })).data!;
    await api.teams({ teamId: design.id }).projects.post({ key: 'DES', name: 'Design' });
    await api.projects({ projectKey: 'DES' }).cycles.post(sprint('DES old', -10, -4));
    await api.projects({ projectKey: 'DES' }).cycles.post(sprint('DES now', -2, 6));
    const teamName = (await api.teams({ teamId }).get()).data!.name;

    const res = await api.workspaces({ workspaceId }).cycles.velocity.get({ query: {} });
    expect(res.status).toBe(200);
    const owners = res.data!.owners.map((o) => [
      o.projectKey ?? o.teamName,
      o.cycles.map((c) => c.name),
    ]);
    expect(owners).toHaveLength(3);
    expect(owners).toEqual(
      expect.arrayContaining([
        ['MKT', ['MKT old']],
        [teamName, ['Sprint 1']],
        ['DES', ['DES old']],
      ]),
    );
    const ours = [
      [teamName, null],
      [teamName, 'MKT'],
    ];
    const theirs = [['Design', 'DES']];
    expect(res.data!.owners.map((o) => [o.teamName, o.projectKey])).toEqual(
      teamName.localeCompare('Design') < 0 ? [...ours, ...theirs] : [...theirs, ...ours],
    );
    expect(res.data!.owners.find((o) => o.teamId === teamId)!.cycles[0]).toMatchObject({
      planned: { issues: 2 },
      completed: { issues: 1 },
      completedPlanned: { issues: 1 },
    });
    expect(
      res.data!.owners.find((o) => o.teamId === teamId)!.cycles[0]!.completedAt,
    ).toBeInstanceOf(Date);

    const des = (await api.projects({ projectKey: 'DES' }).get()).data!.project.id;
    const narrowed = await api.workspaces({ workspaceId }).cycles.velocity.get({
      query: { ids: String(des) },
    });
    expect(narrowed.data!.owners.map((o) => o.projectKey)).toEqual(['DES']);
  });

  it('closes team cycles in a workspace whose limits block cycles', async () => {
    const { api, teamId, workspaceId } = await setup();
    const first = await switchOn(api, teamId);
    setLimits({ blockedFeatures: ['cycles'] });

    expect((await api.cycles({ cycleId: first.id }).get()).status).toBe(404);
    expect((await api.teams({ teamId }).cycles.post(sprint('Next', 14, 20))).status).toBe(404);
    expect((await api.workspaces({ workspaceId }).cycles.get()).data).toEqual([]);
    expect((await api.workspaces({ workspaceId }).cycles.permissions.get()).data).toMatchObject({
      createTeams: [],
      createProjects: [],
    });
    expect((await api.teams({ teamId })['cycle-mode'].put({ teamCycles: false })).status).toBe(403);
  });
});
