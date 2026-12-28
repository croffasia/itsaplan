import { expect, it } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { asc, eq, sql, TransactionRollbackError } from 'drizzle-orm';
import { db } from '../client';
import {
  initiative,
  issue,
  issueTemplate,
  project,
  projectAction,
  projectColumn,
  team,
  workspace,
} from '../schema';

// The data steps of migration 0265. The test seeds the rows, runs the migration and reads them in
// one transaction, then rolls it back: the migration updates every project in the database.

const BEFORE = ['high', ' High ', 'URGENT', 'none', 'critical', null];

it('0265 rewrites the priorities the api no longer takes', async () => {
  const file = new URL('../../drizzle/0265_canonical_priority.sql', import.meta.url);
  const statements = (await Bun.file(file).text()).split('--> statement-breakpoint');
  const after: Record<string, unknown[]> = {};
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

      await tx.insert(issue).values(
        BEFORE.map((priority, index) => ({
          projectId,
          columnId: column!.id,
          sequenceNumber: index + 1,
          title: 'Issue',
          priority,
        })),
      );
      await tx
        .insert(initiative)
        .values(BEFORE.map((priority) => ({ workspaceId: ws!.id, title: 'Goal', priority })));
      await tx
        .insert(issueTemplate)
        .values(BEFORE.map((priority, index) => ({ projectId, name: `T${index}`, priority })));
      await tx.insert(projectAction).values(
        [...BEFORE.map((priority) => ({ priority, typeId: 1 })), { typeId: 1 }].map((effect) => ({
          projectId,
          name: 'Escalate',
          effect,
        })),
      );

      for (const statement of statements) await tx.execute(sql.raw(statement));

      const issues = await tx
        .select({ priority: issue.priority })
        .from(issue)
        .where(eq(issue.projectId, projectId))
        .orderBy(asc(issue.id));
      const initiatives = await tx
        .select({ priority: initiative.priority })
        .from(initiative)
        .where(eq(initiative.workspaceId, ws!.id))
        .orderBy(asc(initiative.id));
      const templates = await tx
        .select({ priority: issueTemplate.priority })
        .from(issueTemplate)
        .where(eq(issueTemplate.projectId, projectId))
        .orderBy(asc(issueTemplate.id));
      const actions = await tx
        .select({ effect: projectAction.effect })
        .from(projectAction)
        .where(eq(projectAction.projectId, projectId))
        .orderBy(asc(projectAction.id));
      after.issues = issues.map((row) => row.priority);
      after.initiatives = initiatives.map((row) => row.priority);
      after.templates = templates.map((row) => row.priority);
      after.actions = actions.map((row) => row.effect);
      tx.rollback();
    });
  } catch (error) {
    if (!(error instanceof TransactionRollbackError)) throw error;
  }

  expect(after).toEqual({
    issues: ['high', 'high', 'urgent', null, 'critical', null],
    initiatives: ['high', 'high', 'urgent', null, 'critical', null],
    templates: ['high', 'high', 'urgent', null, null, null],
    actions: [
      { priority: 'high', typeId: 1 },
      { priority: 'high', typeId: 1 },
      { priority: 'urgent', typeId: 1 },
      { priority: 'none', typeId: 1 },
      { priority: 'critical', typeId: 1 },
      { priority: null, typeId: 1 },
      { typeId: 1 },
    ],
  });
});
