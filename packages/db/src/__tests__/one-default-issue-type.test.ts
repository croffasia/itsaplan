import { expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { asc, eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { db } from '../client';
import { issueType, project, projectTemplate, team, workspace } from '../schema';

// The data steps of migration 0274. The test seeds the rows, runs the migration and reads them in
// one transaction, then rolls it back: the migration updates every project in the database.

// The default flags of a project's types in position order, before and after the migration.
const CASES = [
  { before: [false, true, true, false, true], after: [false, true, false, false, false] },
  { before: [false, true], after: [false, true] },
  { before: [false, false], after: [false, false] },
  { before: [], after: [] },
];

it('0274 leaves one default issue type in a project and in a saved template', async () => {
  const file = new URL('../../drizzle/0274_one_default_issue_type.sql', import.meta.url);
  const statements = (await Bun.file(file).text()).split('--> statement-breakpoint');
  const projects: boolean[][] = [];
  const snapshots: unknown[] = [];
  const snapshotOf = (flags: boolean[]) => ({
    settings: [{ key: 'kept', value: 'true' }],
    issueTypes: flags.map((isDefault, position) => ({
      id: position + 1,
      name: `Type ${position}`,
      isDefault,
      position,
    })),
  });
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
      const projectIds: number[] = [];
      for (const { before } of CASES) {
        const [projectRow] = await tx
          .insert(project)
          .values({ teamId: teamRow!.id, key: randomUUID().slice(0, 8), name: 'Shop' })
          .returning({ id: project.id });
        const projectId = projectRow!.id;
        projectIds.push(projectId);
        // Inserted last to first, so the order of the ids is not the order of the positions.
        const types = before.map((isDefault, position) => ({
          projectId,
          name: `Type ${position}`,
          isDefault,
          position,
        }));
        if (types.length) await tx.insert(issueType).values(types.reverse());
      }
      await tx.insert(projectTemplate).values(
        CASES.map(({ before }) => ({
          workspaceId: ws!.id,
          name: 'Shop',
          snapshot: snapshotOf(before),
        })),
      );

      for (const statement of statements) await tx.execute(sql.raw(statement));

      for (const projectId of projectIds) {
        const rows = await tx
          .select({ isDefault: issueType.isDefault })
          .from(issueType)
          .where(eq(issueType.projectId, projectId))
          .orderBy(asc(issueType.position));
        projects.push(rows.map((row) => row.isDefault));
      }
      const templates = await tx
        .select({ snapshot: projectTemplate.snapshot })
        .from(projectTemplate)
        .where(eq(projectTemplate.workspaceId, ws!.id))
        .orderBy(asc(projectTemplate.id));
      snapshots.push(...templates.map((row) => row.snapshot));
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }

  expect(projects).toEqual(CASES.map(({ after }) => after));
  expect(snapshots).toEqual(CASES.map(({ after }) => snapshotOf(after)));
});
