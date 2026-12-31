import { describe, it, expect, beforeEach } from 'bun:test';
import { agentRun, db, issue, issueStatus } from '@repo/db';
import { and, eq, sql } from 'drizzle-orm';
import { authedApi, type Api, createProject } from '#tests/helpers/app';
import { signUpTestUser, type TestUser } from '#tests/helpers/auth';
import { resetDb } from '#tests/helpers/db';
import { addProjectMember } from '#tests/helpers/members';
import { pulseRows } from '../../service';
import { createAgent } from '#tests/helpers/agents';

// Read-only project analytics. Every figure is derived from the issue /
// project_column / issue_activity / issue_status tables, so the tests build state
// through the real create/move API (which seeds the "created" activity and the
// status history the metrics read) rather than inserting rows. createProject seeds
// five default columns, one per state type.

// Owner + project MKT with the seeded default columns. `col` maps a state type to
// its column id so a test can place an issue in a known state without hardcoding
// ids.
async function setupProject() {
  const owner: TestUser = await signUpTestUser({ name: 'Owner' });
  const asOwner = authedApi(owner.cookie);
  await createProject(asOwner, { key: 'MKT', name: 'Marketing' });
  const view = await asOwner.projects({ projectKey: 'MKT' }).get();
  const columns = view.data!.columns;
  const col: Record<string, number> = {};
  for (const c of columns) col[c.stateType] = c.id;
  return { asOwner, owner, columns, col };
}

async function createIssue(
  asOwner: Api,
  columnId: number,
  extra: {
    title?: string;
    priority?: 'urgent' | 'high' | 'medium' | 'low' | null;
    dueDate?: string | null;
    assigneeUserId?: string | null;
    typeId?: number | null;
    initiativeId?: number | null;
    cycleId?: number | null;
  } = {},
) {
  const { title = 'Task', ...rest } = extra;
  const res = await asOwner
    .projects({ projectKey: 'MKT' })
    .issues.post({ columnId, title, ...rest });
  if (!res.data) throw new Error(`createIssue failed with status ${res.status}`);
  return res.data;
}

// Planned far ahead, so the cycle is open to new issues whatever the date.
async function createCycle(asOwner: Api, projectKey: string) {
  const res = await asOwner
    .projects({ projectKey })
    .cycles.post({ name: 'Sprint', startDate: '2099-01-01', endDate: '2099-01-14' });
  if (!res.data) throw new Error(`createCycle failed with status ${res.status}`);
  return res.data;
}

// Moving an issue to another column opens a stretch of its status history carrying
// the state type of the destination — what the closing metrics are counted from.
function moveIssue(asOwner: Api, issueId: number, columnId: number) {
  return asOwner.issues({ issueId }).patch({ columnId });
}

describe('analytics', () => {
  beforeEach(async () => {
    await resetDb();
  });

  describe('stats', () => {
    it('returns all-zero stats for an empty project', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual({
        open: 0,
        inProgress: 0,
        backlog: 0,
        overdue: 0,
        unassigned: 0,
        closedLast7d: 0,
      });
    });

    it('counts open, in-progress and backlog and excludes completed/canceled', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog);
      await createIssue(asOwner, col.unstarted);
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.completed);
      await createIssue(asOwner, col.canceled);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.status).toBe(200);
      // open = backlog + unstarted + started; completed and canceled are excluded.
      expect(res.data).toMatchObject({ open: 3, inProgress: 1, backlog: 1 });
    });

    it('counts overdue open issues and ignores completed and no-due-date ones', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started, { dueDate: '2000-01-01' });
      await createIssue(asOwner, col.completed, { dueDate: '2000-01-01' });
      await createIssue(asOwner, col.started);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.overdue).toBe(1);
    });

    it('counts only open issues without an assignee as unassigned', async () => {
      const { asOwner, owner, col } = await setupProject();
      await createIssue(asOwner, col.started, { assigneeUserId: owner.userId });
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.completed);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.unassigned).toBe(1);
    });

    it('leaves archived issues out of the current figures', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog);
      for (const columnId of [col.backlog, col.started]) {
        const archived = await createIssue(asOwner, columnId, { dueDate: '2000-01-01' });
        await asOwner.issues({ issueId: archived.id }).archive.post();
      }

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data).toMatchObject({
        open: 1,
        inProgress: 0,
        backlog: 1,
        overdue: 0,
        unassigned: 1,
      });
    });

    it('keeps counting a closing after the issue is archived', async () => {
      const { asOwner, col } = await setupProject();
      const closed = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, closed.id, col.completed);
      const archived = await asOwner.issues({ issueId: closed.id }).archive.post();
      expect(archived.data?.archivedAt).toBeTruthy();

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
    });

    it('counts issues moved to a completed column as closedLast7d', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
    });

    it('keeps counting a closing after its column is renamed', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      await asOwner
        .projects({ projectKey: 'MKT' })
        .columns({ columnId: col.completed })
        .patch({ name: 'Shipped' });

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
      const throughput = await asOwner.projects({ projectKey: 'MKT' }).analytics.throughput.get();
      expect(throughput.data?.[0]).toMatchObject({ closed: 1 });
    });

    it('keeps counting a closing after its column stops being a completed one', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      await asOwner
        .projects({ projectKey: 'MKT' })
        .columns({ columnId: col.completed })
        .patch({ stateType: 'started' });

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
    });

    it('does not count a move between two completed columns as a second closing', async () => {
      const { asOwner, col } = await setupProject();
      const released = await asOwner
        .projects({ projectKey: 'MKT' })
        .columns.post({ name: 'Released', stateType: 'completed' });
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      await moveIssue(asOwner, issue.id, released.data!.id);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
    });

    it('dates a closing by its first completed column, not by a later move to another', async () => {
      const { asOwner, col } = await setupProject();
      const released = await asOwner
        .projects({ projectKey: 'MKT' })
        .columns.post({ name: 'Released', stateType: 'completed' });
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      // Closed ten days ago: no route moves an issue in the past.
      await db
        .update(issueStatus)
        .set({
          enteredAt: sql`${issueStatus.enteredAt} - interval '10 days'`,
          leftAt: sql`${issueStatus.leftAt} - interval '10 days'`,
        })
        .where(eq(issueStatus.issueId, issue.id));
      await moveIssue(asOwner, issue.id, released.data!.id);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(0);
    });

    it('counts an issue closed, reopened and closed again once', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      await moveIssue(asOwner, issue.id, col.started);
      await moveIssue(asOwner, issue.id, col.completed);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(1);
    });

    it('counts no closing for an issue that was reopened and left open', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);
      await moveIssue(asOwner, issue.id, col.started);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.stats.get();
      expect(res.data?.closedLast7d).toBe(0);
    });
  });

  describe('breakdown', () => {
    it('groups by status returning every column in work-items order, empty ones included', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog);
      await createIssue(asOwner, col.backlog);
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'status' } });
      expect(res.status).toBe(200);
      expect(res.data?.map((i) => i.label)).toEqual([
        'Backlog',
        'Todo',
        'In Progress',
        'Done',
        'Canceled',
      ]);
      expect(res.data?.find((i) => i.label === 'Backlog')).toMatchObject({
        count: 2,
        key: String(col.backlog),
      });
      expect(res.data?.find((i) => i.label === 'In Progress')?.count).toBe(1);
      expect(res.data?.find((i) => i.label === 'Done')?.count).toBe(0);
    });

    it('groups by priority with a labelled No-priority bucket', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started, { priority: 'high' });
      await createIssue(asOwner, col.started, { priority: 'high' });
      await createIssue(asOwner, col.started, { priority: 'low' });
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'priority' } });
      expect(res.status).toBe(200);
      expect(res.data?.find((i) => i.key === 'high')).toMatchObject({ label: 'High', count: 2 });
      expect(res.data?.find((i) => i.key === 'low')).toMatchObject({ label: 'Low', count: 1 });
      expect(res.data?.find((i) => i.key === 'none')).toMatchObject({
        label: 'No priority',
        count: 1,
      });
    });

    it('groups by type with a No-type bucket', async () => {
      const { asOwner, col } = await setupProject();
      const type = await asOwner
        .projects({ projectKey: 'MKT' })
        ['issue-types'].post({ name: 'Bug' });
      await createIssue(asOwner, col.started, { typeId: type.data!.id });
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'type' } });
      expect(res.status).toBe(200);
      expect(res.data?.find((i) => i.key === String(type.data!.id))).toMatchObject({
        label: 'Bug',
        count: 1,
      });
      expect(res.data?.find((i) => i.key === 'none')).toMatchObject({ label: 'No type', count: 1 });
    });

    it('groups by assignee with an Unassigned bucket', async () => {
      const { asOwner, owner, col } = await setupProject();
      await createIssue(asOwner, col.started, { assigneeUserId: owner.userId });
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'assignee' } });
      expect(res.status).toBe(200);
      expect(res.data?.find((i) => i.key === owner.userId)).toMatchObject({
        label: 'Owner',
        count: 1,
      });
      expect(res.data?.find((i) => i.key === 'none')).toMatchObject({
        label: 'Unassigned',
        count: 1,
      });
    });

    it('groups by delegate with a Not-delegated bucket', async () => {
      const { asOwner, col } = await setupProject();
      const agent = await makeAgent(asOwner, 'helperbot');
      const delegated = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: delegated.id }).patch({ delegateUserId: agent.userId });
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'delegate' } });
      expect(res.status).toBe(200);
      expect(res.data?.find((i) => i.key === agent.userId)).toMatchObject({
        label: 'helperbot',
        count: 1,
      });
      expect(res.data?.find((i) => i.key === 'none')).toMatchObject({
        label: 'Not delegated',
        count: 1,
      });
    });

    it('leaves archived issues out of every grouping', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started, { priority: 'high' });
      const archived = await createIssue(asOwner, col.started, { priority: 'high' });
      await asOwner.issues({ issueId: archived.id }).archive.post();

      for (const by of ['status', 'priority', 'type', 'assignee', 'delegate'] as const) {
        const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.breakdown.get({
          query: { by },
        });
        expect(res.data?.reduce((total, item) => total + item.count, 0)).toBe(1);
      }
    });

    it('keeps a column with only archived issues at zero', async () => {
      const { asOwner, col } = await setupProject();
      const archived = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: archived.id }).archive.post();

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'status' } });
      expect(res.data?.find((i) => i.key === String(col.started))?.count).toBe(0);
    });

    it('counts only the issues of the given cycle, every column still listed', async () => {
      const { asOwner, col } = await setupProject();
      const cycle = await createCycle(asOwner, 'MKT');
      await createIssue(asOwner, col.backlog, { priority: 'high', cycleId: cycle.id });
      await createIssue(asOwner, col.started, { priority: 'high', cycleId: cycle.id });
      await createIssue(asOwner, col.started, { priority: 'high' });

      const mkt = asOwner.projects({ projectKey: 'MKT' });
      const status = await mkt.analytics.breakdown.get({
        query: { by: 'status', cycleId: cycle.id },
      });
      expect(status.status).toBe(200);
      expect(status.data?.map((i) => [i.label, i.count])).toEqual([
        ['Backlog', 1],
        ['Todo', 0],
        ['In Progress', 1],
        ['Done', 0],
        ['Canceled', 0],
      ]);

      for (const by of ['priority', 'type', 'assignee', 'delegate'] as const) {
        const res = await mkt.analytics.breakdown.get({ query: { by, cycleId: cycle.id } });
        expect(res.data?.reduce((total, item) => total + item.count, 0)).toBe(2);
      }
    });

    it('counts nothing for a cycle of another project', async () => {
      const { asOwner, col } = await setupProject();
      const own = await createCycle(asOwner, 'MKT');
      await createIssue(asOwner, col.started, { cycleId: own.id });
      await createProject(asOwner, { key: 'OPS', name: 'Operations' });
      const foreign = await createCycle(asOwner, 'OPS');
      const opsColumn = (await asOwner.projects({ projectKey: 'OPS' }).get()).data!.columns[0]!;
      await asOwner
        .projects({ projectKey: 'OPS' })
        .issues.post({ columnId: opsColumn.id, title: 'Ops task', cycleId: foreign.id });

      for (const by of ['status', 'priority', 'type', 'assignee', 'delegate'] as const) {
        const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.breakdown.get({
          query: { by, cycleId: foreign.id },
        });
        expect(res.status).toBe(200);
        expect(res.data?.reduce((total, item) => total + item.count, 0)).toBe(0);
      }
    });

    it('rejects a cycleId that is not an integer', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'status', cycleId: 1.5 } });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown group-by value', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.breakdown.get({ query: { by: 'nonsense' as unknown as 'status' } });
      expect(res.status).toBe(400);
    });
  });

  describe('pulse', () => {
    it('counts the authenticated actor independently of assignment', async () => {
      const { asOwner, owner, col } = await setupProject();
      const second = await signUpTestUser({ name: 'Second' });
      const invited = await asOwner
        .projects({ projectKey: 'MKT' })
        .invites.post({ email: second.email, role: 'owner' });
      expect(invited.status).toBe(201);
      const asSecond = authedApi(second.cookie);
      await asSecond.invites({ token: invited.data!.token }).accept.post();
      await createIssue(asOwner, col.started, { assigneeUserId: second.userId });
      await createIssue(asSecond, col.started, { assigneeUserId: owner.userId });
      await createIssue(asSecond, col.started);
      for (const unit of ['hour', 'day', 'week'] as const) {
        const all = await asOwner
          .projects({ projectKey: 'MKT' })
          .analytics.pulse.get({ query: { unit, columns: 2 } });
        const mine = await asOwner
          .projects({ projectKey: 'MKT' })
          .analytics.pulse.get({ query: { unit, columns: 2, scope: 'me' } });
        const theirs = await asSecond
          .projects({ projectKey: 'MKT' })
          .analytics.pulse.get({ query: { unit, columns: 2, scope: 'me' } });
        expect(mine.status).toBe(200);
        expect(theirs.status).toBe(200);
        expect(mine.data!.reduce((sum, b) => sum + b.count, 0)).toBe(1);
        expect(theirs.data!.reduce((sum, b) => sum + b.count, 0)).toBe(2);
        expect(all.data!.reduce((sum, b) => sum + b.count, 0)).toBe(3);
        expect(mine.data!.map((b) => b.label)).toEqual(all.data!.map((b) => b.label));
      }
    });

    it('keeps empty personal periods zero-filled and rejects unknown scopes', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { scope: 'me', columns: 2 } });
      expect(res.status).toBe(200);
      expect(res.data).toHaveLength(14);
      expect(res.data!.every((b) => b.count === 0)).toBe(true);
      const invalid = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { scope: 'unknown' as 'me' } });
      expect(invalid.status).toBe(400);
      const outsider = await signUpTestUser();
      const denied = await authedApi(outsider.cookie)
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { scope: 'me' } });
      expect(denied.status).toBe(403);
    });

    it('returns a zero-filled default day series for an empty project', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.pulse.get();
      expect(res.status).toBe(200);
      // Default: 26 day columns of 7 cells each, all zero.
      expect(res.data).toHaveLength(26 * pulseRows('day'));
      expect(res.data?.every((b) => b.count === 0)).toBe(true);
      expect(typeof res.data?.[0].label).toBe('string');
    });

    it('reflects activity in the series', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.pulse.get();
      const total = res.data?.reduce((sum, b) => sum + b.count, 0);
      // The one "created" activity lands in the current bucket.
      expect(total).toBe(1);
    });

    it('honors unit and columns', async () => {
      const { asOwner } = await setupProject();
      const hour = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { unit: 'hour', columns: 2 } });
      expect(hour.data).toHaveLength(2 * pulseRows('hour'));

      const week = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { unit: 'week', columns: 5 } });
      expect(week.data).toHaveLength(5 * pulseRows('week'));
    });

    it("clamps columns to the unit's bounds", async () => {
      const { asOwner } = await setupProject();
      const tooMany = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { unit: 'day', columns: 10000 } });
      expect(tooMany.data).toHaveLength(160 * pulseRows('day'));

      const tooFew = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { unit: 'day', columns: 0 } });
      expect(tooFew.data).toHaveLength(1 * pulseRows('day'));
    });

    it('rejects an unknown unit', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.pulse.get({ query: { unit: 'nonsense' as unknown as 'day' } });
      expect(res.status).toBe(400);
    });
  });

  describe('throughput', () => {
    it('returns an empty series for a project with no activity', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.throughput.get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });

    it('counts created and closed issues in the current week', async () => {
      const { asOwner, col } = await setupProject();
      const a = await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);
      await moveIssue(asOwner, a.id, col.completed);

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.throughput.get();
      expect(res.status).toBe(200);
      expect(res.data).toHaveLength(1);
      expect(res.data?.[0]).toMatchObject({ created: 2, closed: 1 });
    });
  });

  describe('burnup', () => {
    const burnup = (api: Api, query: Record<string, number> = {}) =>
      api.projects({ projectKey: 'MKT' }).analytics.burnup.get({ query });

    // Treaty turns date-shaped strings into Date objects on the way in; compare the
    // calendar day.
    const dayOf = (v: unknown) => new Date(v as string).toISOString().slice(0, 10);

    it('returns a flat zero series and no forecast for an empty project', async () => {
      const { asOwner } = await setupProject();
      const res = await burnup(asOwner);
      expect(res.status).toBe(200);
      expect(res.data?.days).toHaveLength(90);
      expect(res.data?.days.at(-1)).toMatchObject({ scope: 0, started: 0, completed: 0 });
      expect(res.data?.forecast).toEqual({
        windowDays: 28,
        velocityPerDay: 0,
        scopeGrowthPerDay: 0,
        remaining: 0,
        projectedScope: 0,
        projectedDate: null,
        optimisticDate: null,
        pessimisticDate: null,
      });
      expect(res.data?.targetDate).toBeNull();
    });

    it('counts the state of every issue at the end of today and projects a date', async () => {
      const { asOwner, col } = await setupProject();
      const a = await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.backlog);
      await moveIssue(asOwner, a.id, col.completed);

      const res = await burnup(asOwner);
      expect(res.status).toBe(200);
      const today = res.data!.days.at(-1)!;
      expect(today).toMatchObject({ scope: 3, started: 2, completed: 1 });
      expect(dayOf(today.date)).toBe(dayOf(new Date()));
      // One closing in the latest of the four weeks, weighted 4 of 10 → 4/70 per
      // day, two issues left.
      expect(res.data?.forecast).toMatchObject({ windowDays: 28, remaining: 2 });
      expect(res.data?.forecast.velocityPerDay).toBeCloseTo(0.06, 2);
      const { optimisticDate, projectedDate, pessimisticDate } = res.data!.forecast;
      expect(projectedDate).not.toBeNull();
      expect(dayOf(projectedDate) > dayOf(today.date)).toBe(true);
      expect(dayOf(optimisticDate) < dayOf(projectedDate)).toBe(true);
      expect(dayOf(pessimisticDate) > dayOf(projectedDate)).toBe(true);
    });

    it('counts a status across UTC midnight and removes it on the UTC archive day', async () => {
      const { asOwner, col } = await setupProject();
      const open = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: open.id }).archive.post();

      const midnight = new Date();
      midnight.setUTCHours(0, 0, 0, 0);
      midnight.setUTCDate(midnight.getUTCDate() - 2);
      const enteredAt = new Date(midnight.getTime() - 60_000);
      const archivedAt = new Date(midnight.getTime() + 60_000);
      await db.update(issueStatus).set({ enteredAt }).where(eq(issueStatus.issueId, open.id));
      await db.update(issue).set({ archivedAt }).where(eq(issue.id, open.id));

      const res = await burnup(asOwner);
      expect(res.status).toBe(200);
      const inScope = res.data!.days.filter((d) => d.scope > 0);
      expect(inScope.map((d) => dayOf(d.date))).toEqual([dayOf(enteredAt)]);
      expect(inScope[0]).toMatchObject({ started: 1, completed: 0 });
    });

    it('keeps the first day when an issue closes at the next UTC midnight', async () => {
      const { asOwner, col } = await setupProject();
      const task = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, task.id, col.completed);

      const closed = new Date();
      closed.setUTCHours(0, 0, 0, 0);
      closed.setUTCDate(closed.getUTCDate() - 5);
      const started = new Date(closed.getTime() - 60_000);
      const taskHistory = eq(issueStatus.issueId, task.id);
      await db
        .update(issueStatus)
        .set({ enteredAt: started, leftAt: closed })
        .where(and(taskHistory, eq(issueStatus.stateType, 'started')));
      await db
        .update(issueStatus)
        .set({ enteredAt: closed })
        .where(and(taskHistory, eq(issueStatus.stateType, 'completed')));

      const res = await burnup(asOwner, { days: 7 });
      expect(res.status).toBe(200);
      const [first, second] = res.data!.days;
      expect(dayOf(first!.date)).toBe(dayOf(started));
      expect(first).toMatchObject({ scope: 1, started: 1, completed: 0 });
      expect(second).toMatchObject({ scope: 1, started: 1, completed: 1 });
    });

    it('drops canceled issues from the scope and gives no date without closings', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog);
      const b = await createIssue(asOwner, col.backlog);
      await moveIssue(asOwner, b.id, col.canceled);

      const res = await burnup(asOwner);
      expect(res.status).toBe(200);
      expect(res.data?.days.at(-1)).toMatchObject({ scope: 1, started: 0, completed: 0 });
      expect(res.data?.forecast).toMatchObject({ remaining: 1, projectedDate: null });
    });

    it('drops an issue archived unfinished from the scope and keeps an archived closed one', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog);
      const open = await createIssue(asOwner, col.started);
      const done = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, done.id, col.completed);
      await asOwner.issues({ issueId: open.id }).archive.post();
      await asOwner.issues({ issueId: done.id }).archive.post();

      const res = await burnup(asOwner);
      expect(res.status).toBe(200);
      expect(res.data?.days.at(-1)).toMatchObject({ scope: 2, started: 1, completed: 1 });
      expect(res.data?.forecast.remaining).toBe(1);
    });

    it('keeps an issue archived unfinished in the scope of the days before it was archived', async () => {
      const { asOwner, col } = await setupProject();
      const open = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: open.id }).archive.post();
      // No route moves a status stretch or an archive into the past, so both are set
      // directly.
      await db
        .update(issueStatus)
        .set({ enteredAt: sql`now() - interval '3 days'` })
        .where(eq(issueStatus.issueId, open.id));
      await db
        .update(issue)
        .set({ archivedAt: sql`now() - interval '1 day'` })
        .where(eq(issue.id, open.id));

      const days = (await burnup(asOwner)).data!.days;
      expect(days.at(-3)).toMatchObject({ scope: 1, started: 1, completed: 0 });
      expect(days.at(-2)).toMatchObject({ scope: 0, started: 0 });
      expect(days.at(-1)).toMatchObject({ scope: 0, started: 0 });
    });

    it('limits the series to one initiative and returns its target date', async () => {
      const { asOwner, col } = await setupProject();
      const created = await asOwner
        .projects({ projectKey: 'MKT' })
        .initiatives.post({ title: 'Launch', targetDate: '2030-06-30' });
      expect(created.status).toBe(201);
      const initiativeId = created.data!.id;
      await createIssue(asOwner, col.started, { initiativeId });
      await createIssue(asOwner, col.started);

      const res = await burnup(asOwner, { initiativeId });
      expect(res.status).toBe(200);
      expect(res.data?.days.at(-1)).toMatchObject({ scope: 1, started: 1, completed: 0 });
      expect(dayOf(res.data?.targetDate)).toBe('2030-06-30');
    });

    it('returns 404 for an initiative that is not in the project', async () => {
      const { asOwner } = await setupProject();
      const res = await burnup(asOwner, { initiativeId: 999999 });
      expect(res.status).toBe(404);
    });

    it('returns 404 for an initiative the reader does not see from the project', async () => {
      const { asOwner, owner } = await setupProject();
      const workspaceId = owner.workspaceId!;
      const design = (await asOwner.teams.post({ name: 'Design', slug: 'design', workspaceId }))
        .data!;
      const brand = await asOwner
        .workspaces({ workspaceId })
        .initiatives.post({ title: 'Brand', teamId: design.id, targetDate: '2030-06-30' });
      const asMember = await addProjectMember(asOwner, 'MKT');

      expect((await burnup(asMember, { initiativeId: brand.data!.id })).status).toBe(404);
      expect((await burnup(asOwner, { initiativeId: brand.data!.id })).status).toBe(200);
    });

    it('clamps the window to at least a week and the forecast window to a week', async () => {
      const { asOwner } = await setupProject();
      const res = await burnup(asOwner, { days: 1, forecastWeeks: 0 });
      expect(res.status).toBe(200);
      expect(res.data?.days).toHaveLength(7);
      expect(res.data?.forecast.windowDays).toBe(6);
    });
  });

  describe('activity', () => {
    it('returns the feed with issue context, newest first', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.backlog, { title: 'Alpha' });

      const res = await asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get();
      expect(res.status).toBe(200);
      expect(res.data?.items).toHaveLength(1);
      expect(res.data?.items[0]).toMatchObject({
        action: 'created',
        kind: 'activity',
        issueTitle: 'Alpha',
      });
      expect(typeof res.data?.items[0].issueSequence).toBe('number');
      expect(res.data?.nextCursor).toBeNull();
    });

    it('paginates with the keyset cursor', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);

      const first = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { limit: 2 } });
      expect(first.data?.items).toHaveLength(2);
      expect(first.data?.nextCursor).not.toBeNull();

      const second = await asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get({
        query: { limit: 2, cursor: JSON.stringify(first.data!.nextCursor) },
      });
      expect(second.data?.items).toHaveLength(1);
      expect(second.data?.nextCursor).toBeNull();

      const firstIds = first.data!.items.map((i) => i.id);
      const secondIds = second.data!.items.map((i) => i.id);
      expect(firstIds).not.toContain(secondIds[0]);
    });

    it('filters by action', async () => {
      const { asOwner, col } = await setupProject();
      const issue = await createIssue(asOwner, col.started);
      await moveIssue(asOwner, issue.id, col.completed);

      const status = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { action: 'status' } });
      expect(status.data?.items).toHaveLength(1);
      expect(status.data?.items[0]).toMatchObject({
        action: 'status',
        payload: { to: { value: 'Done', id: col.completed, stateType: 'completed' } },
      });

      const created = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { action: 'created' } });
      expect(created.data?.items).toHaveLength(1);
      expect(created.data?.items[0]?.action).toBe('created');
    });

    it('filters by actor', async () => {
      const { asOwner, owner, col } = await setupProject();
      // The "created" activity is attributed to the session user who created it.
      await createIssue(asOwner, col.started);

      const mine = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { actorUserId: owner.userId } });
      expect(mine.data?.items.length).toBeGreaterThan(0);
      expect(mine.data?.items.every((i) => i.actorUserId === owner.userId)).toBe(true);

      const other = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { actorUserId: 'no-such-user' } });
      expect(other.data?.items).toHaveLength(0);
    });

    it('filters by issue ids and returns nothing for a filter with no valid ids', async () => {
      const { asOwner, col } = await setupProject();
      const a = await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);

      const scoped = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { issueIds: String(a.id) } });
      expect(scoped.data?.items.length).toBeGreaterThan(0);
      expect(scoped.data?.items.every((i) => i.issueId === a.id)).toBe(true);

      const none = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { issueIds: 'abc' } });
      expect(none.data?.items).toHaveLength(0);
    });

    it('limits the feed to a period', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started);
      const past = new Date(Date.now() - 60_000).toISOString();
      const future = new Date(Date.now() + 60_000).toISOString();
      const feed = (query: { from?: string; to?: string }) =>
        asOwner.projects({ projectKey: 'MKT' }).analytics.activity.get({ query });

      expect((await feed({ from: past, to: future })).data?.items).toHaveLength(1);
      expect((await feed({ from: future })).data?.items).toHaveLength(0);
      expect((await feed({ to: past })).data?.items).toHaveLength(0);
      expect((await feed({ from: 'yesterday' })).status).toBe(400);
    });

    it('clamps a limit below 1 up to a single item', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { limit: 0 } });
      expect(res.status).toBe(200);
      // limit 0 is clamped to 1, so the page holds one item and reports more.
      expect(res.data?.items).toHaveLength(1);
      expect(res.data?.nextCursor).not.toBeNull();
    });

    it('ignores a malformed cursor and serves the first page', async () => {
      const { asOwner, col } = await setupProject();
      await createIssue(asOwner, col.started);
      await createIssue(asOwner, col.started);

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        .analytics.activity.get({ query: { cursor: 'not-json' } });
      expect(res.status).toBe(200);
      expect(res.data?.items).toHaveLength(2);
    });
  });

  // Creates an agent (external by default) and returns its bot user id, so a test
  // can delegate an issue to it or assert the workload roster.
  async function makeAgent(
    asOwner: Api,
    username: string,
    kind: 'external' | 'internal' = 'external',
  ) {
    const res = await createAgent(asOwner, 'MKT', { name: username, username, kind });
    if (!res.data) throw new Error(`createAgent failed with status ${res.status}`);
    return res.data.agent;
  }

  // Two pending runs of one agent, on two issues: the first is left waiting and the
  // second is put where an agent works on it. No route starts a run, so the row is set.
  async function queuedAndRunning() {
    const { asOwner, col } = await setupProject();
    await makeAgent(asOwner, 'helperbot', 'internal');
    for (const title of ['Waiting', 'Working']) {
      const created = await createIssue(asOwner, col.unstarted, { title });
      await asOwner
        .issues({ issueId: created.id })
        .comments.post({ body: '@helperbot check this' });
    }
    const runs = await db.select({ id: agentRun.id }).from(agentRun).orderBy(agentRun.id);
    expect(runs).toHaveLength(2);
    const startedAt = new Date();
    await db
      .update(agentRun)
      .set({
        startedAt,
        executionStartedAt: startedAt,
        nextAttemptAt: new Date(startedAt.getTime() + 60_000),
      })
      .where(eq(agentRun.id, runs[1]!.id));
    return { asOwner, queuedId: runs[0]!.id, runningId: runs[1]!.id };
  }

  describe('agent runs', () => {
    it('tells a waiting pending run from one an agent works on', async () => {
      const { asOwner, queuedId, runningId } = await queuedAndRunning();
      const res = await asOwner.projects({ projectKey: 'MKT' })['analytics']['agent-runs'].get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject([
        { id: runningId, status: 'pending', executionState: 'running' },
        { id: queuedId, status: 'pending', executionState: 'queued' },
      ]);
    });

    it('returns an empty feed for a project with no runs', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' })['analytics']['agent-runs'].get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });

    it('accepts a status filter', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-runs'].get({ query: { status: 'failed' } });
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });

    it('gives no number for an issue moved to another project', async () => {
      const { asOwner, col } = await setupProject();
      const ops = (await createProject(asOwner, { key: 'OPS', name: 'Operations' })).data!;
      await makeAgent(asOwner, 'helperbot', 'internal');
      const issue = await createIssue(asOwner, col.unstarted);
      await asOwner.issues({ issueId: issue.id }).comments.post({ body: '@helperbot check this' });
      const feed = () => asOwner.projects({ projectKey: 'MKT' })['analytics']['agent-runs'].get();
      expect((await feed()).data).toMatchObject([{ issueSequence: issue.sequenceNumber }]);

      await asOwner.issues({ issueId: issue.id }).move.post({ projectId: ops.id });

      expect((await feed()).data).toMatchObject([{ issueId: issue.id, issueSequence: null }]);
    });

    it('rejects an unknown status', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-runs'].get({ query: { status: 'nonsense' as unknown as 'failed' } });
      expect(res.status).toBe(400);
    });
  });

  describe('agent run stats', () => {
    it('returns all-zero counts for a project with no runs', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-run-stats'].get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual({
        total: 0,
        success: 0,
        failed: 0,
        pending: 0,
        queued: 0,
        running: 0,
      });
    });

    it('splits the pending runs into queued and running', async () => {
      const { asOwner } = await queuedAndRunning();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-run-stats'].get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual({
        total: 2,
        success: 0,
        failed: 0,
        pending: 2,
        queued: 1,
        running: 1,
      });
    });
  });

  describe('webhook stats', () => {
    it('returns all-zero counts for a project with no webhooks', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'MKT' })['analytics']['webhook-stats'].get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual({
        total: 0,
        success: 0,
        failed: 0,
        pending: 0,
        activeWebhooks: 0,
        disabledWebhooks: 0,
      });
    });

    it('reflects the active and disabled subscription split', async () => {
      const { asOwner } = await setupProject();
      const scope = asOwner.projects({ projectKey: 'MKT' });
      const active = await scope.webhooks.post({
        url: 'https://example.com/a',
        events: ['issue.created'],
      });
      await scope.webhooks.post({ url: 'https://example.com/b', events: ['issue.created'] });
      // Disable one so the counts split.
      await asOwner.webhooks({ webhookId: active.data!.id }).patch({ isActive: false });

      const res = await scope['analytics']['webhook-stats'].get();
      expect(res.status).toBe(200);
      expect(res.data).toMatchObject({ activeWebhooks: 1, disabledWebhooks: 1 });
    });
  });

  describe('agent workload', () => {
    it('returns an empty roster for a project with no agents', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-workload'].get();
      expect(res.status).toBe(200);
      expect(res.data).toEqual([]);
    });

    it('counts open issues delegated to an agent and reports zero runs', async () => {
      const { asOwner, col } = await setupProject();
      const agent = await makeAgent(asOwner, 'helperbot');
      const issue = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: issue.id }).patch({ delegateUserId: agent.userId });

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-workload'].get();
      expect(res.status).toBe(200);
      const row = res.data?.find((r) => r.agentId === agent.id);
      expect(row).toMatchObject({
        agentName: 'helperbot',
        delegatedOpen: 1,
        runsTotal: 0,
        runsSuccess: 0,
        runsFailed: 0,
      });
    });

    it('excludes completed and canceled issues from the delegated count', async () => {
      const { asOwner, col } = await setupProject();
      const agent = await makeAgent(asOwner, 'helperbot');
      const open = await createIssue(asOwner, col.started);
      const done = await createIssue(asOwner, col.completed);
      await asOwner.issues({ issueId: open.id }).patch({ delegateUserId: agent.userId });
      await asOwner.issues({ issueId: done.id }).patch({ delegateUserId: agent.userId });

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-workload'].get();
      const row = res.data?.find((r) => r.agentId === agent.id);
      expect(row?.delegatedOpen).toBe(1);
    });

    it('leaves archived issues out of the delegated count', async () => {
      const { asOwner, col } = await setupProject();
      const agent = await makeAgent(asOwner, 'helperbot');
      const open = await createIssue(asOwner, col.started);
      const archived = await createIssue(asOwner, col.started);
      await asOwner.issues({ issueId: open.id }).patch({ delegateUserId: agent.userId });
      await asOwner.issues({ issueId: archived.id }).patch({ delegateUserId: agent.userId });
      await asOwner.issues({ issueId: archived.id }).archive.post();

      const res = await asOwner
        .projects({ projectKey: 'MKT' })
        ['analytics']['agent-workload'].get();
      const row = res.data?.find((r) => r.agentId === agent.id);
      expect(row?.delegatedOpen).toBe(1);
    });
  });

  describe('access', () => {
    it('returns 404 for an unknown project', async () => {
      const { asOwner } = await setupProject();
      const res = await asOwner.projects({ projectKey: 'NOPE' }).analytics.stats.get();
      expect(res.status).toBe(404);
    });

    it('denies a non-member on every analytics route', async () => {
      await setupProject();
      const outsider = authedApi((await signUpTestUser()).cookie);
      const scope = outsider.projects({ projectKey: 'MKT' });

      // Guard-thrown 403 is not in Treaty's inferred error-status union, so assert
      // the top-level HTTP status rather than error.status.
      expect((await scope.analytics.stats.get()).status).toBe(403);
      expect((await scope.analytics.breakdown.get({ query: { by: 'status' } })).status).toBe(403);
      expect((await scope.analytics.pulse.get()).status).toBe(403);
      expect((await scope.analytics.throughput.get()).status).toBe(403);
      expect((await scope.analytics.burnup.get()).status).toBe(403);
      expect((await scope.analytics.activity.get()).status).toBe(403);
      expect((await scope['analytics']['agent-runs'].get()).status).toBe(403);
      expect((await scope['analytics']['agent-run-stats'].get()).status).toBe(403);
      expect((await scope['analytics']['webhook-stats'].get()).status).toBe(403);
      expect((await scope['analytics']['agent-workload'].get()).status).toBe(403);
    });
  });
});
