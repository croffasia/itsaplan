import { db, issueType, project } from '@repo/db';
import { and, eq, ne, sql } from 'drizzle-orm';

// Data access for issue types. An issue type belongs to one project. Deleting a
// type sets type_id NULL on its issues and cascades to its type-scoped custom
// fields (and those fields' options and values), all via the schema's ON DELETE
// clauses.

export interface IssueTypeRow {
  id: number;
  projectId: number;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  position: number;
}

export function mapIssueType(row: typeof issueType.$inferSelect): IssueTypeRow {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    icon: row.icon,
    color: row.color,
    isDefault: row.isDefault,
    position: row.position,
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Taken before a write that sets isDefault, so two requests that each set a different default run
// one after the other instead of each holding an issue_type row the other needs.
async function lockProjectTypes(tx: Tx, projectId: number): Promise<void> {
  await tx
    .select({ id: project.id })
    .from(project)
    .where(eq(project.id, projectId))
    .for('no key update');
}

async function clearOtherDefaults(tx: Tx, projectId: number, keepId: number): Promise<void> {
  await tx
    .update(issueType)
    .set({ isDefault: false })
    .where(
      and(
        eq(issueType.projectId, projectId),
        ne(issueType.id, keepId),
        eq(issueType.isDefault, true),
      ),
    );
}

export async function listIssueTypes(projectId: number): Promise<IssueTypeRow[]> {
  const rows = await db
    .select()
    .from(issueType)
    .where(eq(issueType.projectId, projectId))
    .orderBy(issueType.position);
  return rows.map(mapIssueType);
}

export async function createIssueType(input: {
  projectId: number;
  name: string;
  icon?: string;
  color?: string;
  isDefault?: boolean;
}): Promise<IssueTypeRow> {
  return db.transaction(async (tx) => {
    if (input.isDefault) await lockProjectTypes(tx, input.projectId);
    const [{ pos }] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${issueType.position}), -1) + 1` })
      .from(issueType)
      .where(eq(issueType.projectId, input.projectId));
    const [row] = await tx
      .insert(issueType)
      .values({
        projectId: input.projectId,
        name: input.name,
        icon: input.icon ?? '',
        color: input.color ?? '#6b7280',
        isDefault: input.isDefault ?? false,
        position: Number(pos),
      })
      .returning();
    if (input.isDefault) await clearOtherDefaults(tx, input.projectId, row.id);
    return mapIssueType(row);
  });
}

export async function getIssueTypeById(id: number): Promise<IssueTypeRow | null> {
  const rows = await db.select().from(issueType).where(eq(issueType.id, id));
  return rows[0] ? mapIssueType(rows[0]) : null;
}

// Scoped to projectId so an id from another project resolves to null (a 404 at
// the route), never a cross-project edit.
export async function updateIssueType(
  id: number,
  projectId: number,
  patch: { name?: string; color?: string; isDefault?: boolean },
): Promise<IssueTypeRow | null> {
  const scope = and(eq(issueType.id, id), eq(issueType.projectId, projectId));
  const set: Partial<typeof issueType.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.color !== undefined) set.color = patch.color;
  if (patch.isDefault !== undefined) set.isDefault = patch.isDefault;
  if (Object.keys(set).length === 0) {
    const rows = await db.select().from(issueType).where(scope);
    return rows[0] ? mapIssueType(rows[0]) : null;
  }
  return db.transaction(async (tx) => {
    if (patch.isDefault) await lockProjectTypes(tx, projectId);
    const [row] = await tx.update(issueType).set(set).where(scope).returning();
    if (row && patch.isDefault) await clearOtherDefaults(tx, projectId, id);
    return row ? mapIssueType(row) : null;
  });
}

// Scoped to projectId: an id outside the project deletes nothing and returns false.
export async function deleteIssueType(id: number, projectId: number): Promise<boolean> {
  const deleted = await db
    .delete(issueType)
    .where(and(eq(issueType.id, id), eq(issueType.projectId, projectId)))
    .returning({ id: issueType.id });
  return deleted.length > 0;
}
