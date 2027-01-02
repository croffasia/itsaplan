import { expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { asc, eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { db } from '../client';
import { cycle, issue, issueCycle, project, projectColumn, team, workspace } from '../schema';

// The data steps of migration 0270, run in a transaction that is rolled back: they update every
// team and cycle in the database.

const EARLY = new Date('2026-10-05T10:00:00Z');
const LATE = new Date('2026-10-20T10:00:00Z');
const IMPORTED = new Date('2026-11-01T10:00:00Z');
const AGAIN = new Date('2026-11-06T10:00:00Z');
const MOVED = new Date('2026-11-03T10:00:00Z');

it('0270 keeps teams on UTC and leaves one stretch per late issue of an imported cycle, also one that moved on', async () => {
  const file = new URL('../../drizzle/0270_team_timezone.sql', import.meta.url);
  const steps = (await Bun.file(file).text())
    .split('--> statement-breakpoint')
    .filter((statement) => /UPDATE|DELETE/.test(statement));
  let timezone: string | null = null;
  let joined: { title: string; enteredAt: Date }[] = [];
  try {
    await db.transaction(async (tx) => {
      const [ws] = await tx
        .insert(workspace)
        .values({ name: 'Shop', slug: `shop-${randomUUID()}` })
        .returning({ id: workspace.id });
      const [teamRow] = await tx
        .insert(team)
        .values({ workspaceId: ws!.id, name: 'Shop' })
        .returning({ id: team.id });
      const [projectRow] = await tx
        .insert(project)
        .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Shop' })
        .returning({ id: project.id });
      const projectId = projectRow!.id;
      const [column] = await tx
        .insert(projectColumn)
        .values({ projectId, name: 'To do', stateType: 'unstarted', position: 0 })
        .returning({ id: projectColumn.id });

      const dates = { projectId, startDate: '2026-10-01', endDate: '2026-10-14' };
      const [imported, planned] = await tx
        .insert(cycle)
        .values([
          { ...dates, name: 'Imported', createdAt: IMPORTED },
          { ...dates, name: 'Planned', createdAt: new Date('2026-09-20T10:00:00Z') },
        ])
        .returning({ id: cycle.id });
      const leftAt = new Date('2026-11-05T10:00:00Z');
      const late = { cycleId: imported!.id, enteredAt: LATE };
      const early = { cycleId: imported!.id, enteredAt: EARLY };
      const issues = [
        { title: 'late', cycleId: imported!.id, stretches: [late] },
        { title: 'early', cycleId: imported!.id, stretches: [early] },
        { title: 'planned', cycleId: planned!.id, stretches: [{ ...late, cycleId: planned!.id }] },
        { title: 'late, taken off', stretches: [{ ...late, leftAt }] },
        { title: 'early, taken off', stretches: [{ ...early, leftAt }] },
        {
          title: 'added again',
          cycleId: imported!.id,
          stretches: [
            { ...early, leftAt },
            { ...late, enteredAt: AGAIN },
          ],
        },
        {
          title: 'moved on',
          cycleId: planned!.id,
          stretches: [
            { ...late, leftAt: MOVED },
            { cycleId: planned!.id, enteredAt: MOVED },
          ],
        },
        {
          title: 'moved on, taken off',
          stretches: [
            { ...late, leftAt: MOVED },
            { cycleId: planned!.id, enteredAt: MOVED, leftAt },
          ],
        },
        {
          title: 'back, taken off',
          stretches: [
            { ...early, leftAt: LATE },
            { cycleId: planned!.id, enteredAt: LATE, leftAt: MOVED },
            { ...late, enteredAt: MOVED, leftAt },
          ],
        },
      ];
      for (const [index, { stretches, ...values }] of issues.entries()) {
        const [row] = await tx
          .insert(issue)
          .values({ projectId, columnId: column!.id, sequenceNumber: index + 1, ...values })
          .returning({ id: issue.id });
        await tx.insert(issueCycle).values(stretches.map((s) => ({ ...s, issueId: row!.id })));
      }

      for (const statement of steps) await tx.execute(sql.raw(statement));

      const [updated] = await tx
        .select({ timezone: team.timezone })
        .from(team)
        .where(eq(team.id, teamRow!.id));
      timezone = updated!.timezone;
      joined = await tx
        .select({ title: issue.title, enteredAt: issueCycle.enteredAt })
        .from(issueCycle)
        .innerJoin(issue, eq(issue.id, issueCycle.issueId))
        .where(eq(issue.projectId, projectId))
        .orderBy(asc(issueCycle.id));
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }
  expect(timezone as string | null).toBe('UTC');
  expect(joined).toEqual([
    { title: 'late', enteredAt: IMPORTED },
    { title: 'early', enteredAt: EARLY },
    { title: 'planned', enteredAt: LATE },
    { title: 'early, taken off', enteredAt: EARLY },
    { title: 'added again', enteredAt: AGAIN },
    { title: 'moved on', enteredAt: IMPORTED },
    { title: 'moved on', enteredAt: MOVED },
    { title: 'moved on, taken off', enteredAt: IMPORTED },
    { title: 'moved on, taken off', enteredAt: MOVED },
    { title: 'back, taken off', enteredAt: EARLY },
    { title: 'back, taken off', enteredAt: LATE },
  ]);
});
