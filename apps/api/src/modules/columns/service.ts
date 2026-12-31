import {
  db,
  project,
  projectColumn,
  issue,
  issueActivity,
  issueAttachment,
  agentRun,
} from '@repo/db';
import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  notInArray,
  sql,
  type SQLWrapper,
} from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { listedOrder } from '#shared/reorder';
import { assertAssignableMember, getAssignmentEligibility } from '#modules/members/service';
import { recordActivityForIssues, statusSide } from '#modules/issues/activity';
import {
  getIssues,
  readBrokenTreeLinks,
  recordBrokenTreeLinks,
  type BrokenTreeLinks,
} from '#modules/issues/service';
import { emitIssueEvents, issuePayloads } from '#modules/issues/webhook-payload';
import { emitWebhookEvents, projectEventWanted } from '#modules/webhooks/emit';
import { recordStatusChange } from '#modules/issues/status-history';
import { hasUnfinishedStatusRuns, queueStatusRuns } from '#modules/agents/schedules/issue-runs';
import { pushLinkedIssueState } from '#modules/git/issue-sync';

export interface ColumnRow {
  id: number;
  projectId: number;
  name: string;
  stateType: string;
  color: string;
  position: number;
  wipLimit: number | null;
  wipMode: string;
  autoAssignUserId: string | null;
}

export function mapColumn(row: typeof projectColumn.$inferSelect): ColumnRow {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    stateType: row.stateType,
    color: row.color,
    position: row.position,
    wipLimit: row.wipLimit,
    wipMode: row.wipMode,
    autoAssignUserId: row.autoAssignUserId,
  };
}

export async function columnAutoAssignee(
  projectId: number,
  columnId: number,
): Promise<string | null> {
  const [row] = await db
    .select({ userId: projectColumn.autoAssignUserId })
    .from(projectColumn)
    .where(and(eq(projectColumn.id, columnId), eq(projectColumn.projectId, projectId)));
  if (!row?.userId) return null;
  return (await getAssignmentEligibility(projectId, row.userId)) === 'assignable'
    ? row.userId
    : null;
}

export const WIP_LIMIT_EXCEEDED = 'wip_limit_exceeded';

// The error for `incoming` issues entering a column that is at its work-in-progress
// limit, or null when they fit. Only an enforced limit ('hard') refuses; a soft one
// just drives the board's warning treatment. `incoming` is how many issues the write
// carries — a board drag can move a whole selection at once.
//
// Returned rather than thrown because the callers differ: a write a user asked for
// fails with it, while an automation moving issues on its own (subtask rules, a
// merged pull request) leaves the issue where it is instead of failing the action
// that set it off.
//
// The count and the write are separate statements, so two simultaneous moves can
// both pass and leave the column one over. That is left as is: a column over its
// limit is a state the board already has to render (a limit lowered under the
// current count does the same), and locking the column on every drag would cost
// more than the overshoot.
export async function wipLimitBreach(columnId: number, incoming = 1): Promise<HttpError | null> {
  const [column] = await db
    .select({
      name: projectColumn.name,
      limit: projectColumn.wipLimit,
      mode: projectColumn.wipMode,
    })
    .from(projectColumn)
    .where(eq(projectColumn.id, columnId));
  if (!column || column.limit == null || column.mode !== 'hard') return null;

  // Archived issues are off the board, so they do not occupy the column.
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(issue)
    .where(and(eq(issue.columnId, columnId), isNull(issue.archivedAt), isNull(issue.deletedAt)));
  if (count + incoming <= column.limit) return null;

  return new HttpError(
    409,
    `Column "${column.name}" is at its WIP limit of ${column.limit}`,
    WIP_LIMIT_EXCEEDED,
  );
}

// The same check for a write that must fail rather than skip.
export async function assertWipLimit(columnId: number, incoming = 1): Promise<void> {
  const breach = await wipLimitBreach(columnId, incoming);
  if (breach) throw breach;
}

// The work items view's left-to-right order: sorting by state type before position
// keeps a newly added column next to the others of its type rather than at the end.
// Takes the column so db.query can pass its aliased one.
export const stateTypeOrder = (stateType: SQLWrapper) => sql`CASE ${stateType}
    WHEN 'backlog' THEN 0
    WHEN 'unstarted' THEN 1
    WHEN 'started' THEN 2
    WHEN 'completed' THEN 3
    WHEN 'canceled' THEN 4
    ELSE 5
  END`;

export async function listColumns(projectId: number): Promise<ColumnRow[]> {
  const rows = await db
    .select()
    .from(projectColumn)
    .where(eq(projectColumn.projectId, projectId))
    .orderBy(stateTypeOrder(projectColumn.stateType), projectColumn.position);
  return rows.map(mapColumn);
}

export async function createColumn(input: {
  projectId: number;
  name: string;
  stateType: string;
  color?: string;
  wipLimit?: number | null;
  wipMode?: string;
  autoAssignUserId?: string | null;
}): Promise<ColumnRow> {
  await assertAssignableMember(input.projectId, input.autoAssignUserId, undefined, 'Auto-assignee');
  const [{ pos }] = await db
    .select({ pos: sql<number>`COALESCE(MAX(${projectColumn.position}), -1) + 1` })
    .from(projectColumn)
    .where(eq(projectColumn.projectId, input.projectId));
  const [row] = await db
    .insert(projectColumn)
    .values({
      projectId: input.projectId,
      name: input.name,
      stateType: input.stateType,
      color: input.color ?? '#6b7280',
      position: Number(pos),
      wipLimit: input.wipLimit ?? null,
      wipMode: input.wipMode ?? 'soft',
      autoAssignUserId: input.autoAssignUserId ?? null,
    })
    .returning();
  return mapColumn(row);
}

async function getColumnById(id: number): Promise<ColumnRow | null> {
  const rows = await db.select().from(projectColumn).where(eq(projectColumn.id, id));
  return rows[0] ? mapColumn(rows[0]) : null;
}

// Scoped to projectId so a column id from another project resolves to null (the
// route turns that into a 404), never a cross-project edit.
export async function updateColumn(
  id: number,
  projectId: number,
  patch: {
    name?: string;
    color?: string;
    stateType?: string;
    // null clears the limit; absent leaves it as it is.
    wipLimit?: number | null;
    wipMode?: string;
    // null clears the automatic assignment; absent leaves it as it is.
    autoAssignUserId?: string | null;
  },
): Promise<ColumnRow | null> {
  const scope = and(eq(projectColumn.id, id), eq(projectColumn.projectId, projectId));
  if (patch.autoAssignUserId) {
    const [current] = await db
      .select({ userId: projectColumn.autoAssignUserId })
      .from(projectColumn)
      .where(scope);
    await assertAssignableMember(
      projectId,
      patch.autoAssignUserId,
      current?.userId ?? null,
      'Auto-assignee',
    );
  }
  const set: Partial<typeof projectColumn.$inferInsert> = {};
  if (patch.name !== undefined) set.name = patch.name;
  if (patch.color !== undefined) set.color = patch.color;
  if (patch.stateType !== undefined) set.stateType = patch.stateType;
  if (patch.wipLimit !== undefined) set.wipLimit = patch.wipLimit;
  if (patch.wipMode !== undefined) set.wipMode = patch.wipMode;
  if (patch.autoAssignUserId !== undefined) set.autoAssignUserId = patch.autoAssignUserId;
  if (Object.keys(set).length === 0) {
    const rows = await db.select().from(projectColumn).where(scope);
    return rows[0] ? mapColumn(rows[0]) : null;
  }
  const [row] = await db.update(projectColumn).set(set).where(scope).returning();
  return row ? mapColumn(row) : null;
}

// Any column missing from orderedIds is appended in its current order. The two-pass
// update — shift every position out of range, then assign 0..n-1 — keeps the
// UNIQUE(project_id, position) constraint from seeing a transient duplicate.
export async function reorderColumns(projectId: number, orderedIds: number[]): Promise<void> {
  const existing = await listColumns(projectId);
  const known = new Set(existing.map((c) => c.id));
  const finalOrder = new Set(orderedIds.filter((id) => known.has(id)));
  for (const c of existing) finalOrder.add(c.id);
  const { position, listed } = listedOrder(projectColumn.id, [...finalOrder]);

  await db.transaction(async (tx) => {
    await tx
      .update(projectColumn)
      .set({ position: sql`${projectColumn.position} + 1000000` })
      .where(eq(projectColumn.projectId, projectId));
    await tx
      .update(projectColumn)
      .set({ position })
      .where(and(listed, eq(projectColumn.projectId, projectId)));
  });
}

// Archived issues are counted too: deleting the column removes them, and the board does
// not show them.
export async function countColumnIssues(
  columnId: number,
  projectId: number,
): Promise<{ total: number; archived: number }> {
  const column = await getColumnById(columnId);
  if (!column || column.projectId !== projectId)
    throw new HttpError(404, `Column ${columnId} not found`);
  const [counts] = await db
    .select({
      total: sql<number>`count(*)::int`,
      archived: sql<number>`(count(*) filter (where ${issue.archivedAt} is not null))::int`,
    })
    .from(issue)
    .where(and(eq(issue.columnId, columnId), isNull(issue.deletedAt)));
  return counts;
}

const issuesChanged = () =>
  new HttpError(409, 'The issues of this column changed. Check the count and confirm again');

export type DeleteColumnOptions =
  { mode: 'move'; targetColumnId: number } | { mode: 'delete'; issueCount?: number };

// Keep one backlog column per project. The column and its issues go in one
// transaction so neither is left half-deleted.
export async function deleteColumn(
  columnId: number,
  projectId: number,
  opts: DeleteColumnOptions,
  actorUserId?: string | null,
): Promise<void> {
  const column = await getColumnById(columnId);
  if (!column || column.projectId !== projectId)
    throw new HttpError(404, `Column ${columnId} not found`);
  if (await hasUnfinishedStatusRuns(columnId)) {
    throw new HttpError(
      409,
      'Agent schedules of this column have runs in progress. End them or wait for them to finish first',
    );
  }

  let target: ColumnRow | null = null;
  if (opts.mode === 'move') {
    target = await getColumnById(opts.targetColumnId);
    if (!target || target.projectId !== column.projectId)
      throw new HttpError(400, 'Target column must belong to the same project');
    if (target.id === column.id)
      throw new HttpError(400, 'Target column must differ from the deleted column');
  }

  // Read before the transaction deletes the column and its issues: the payloads name the
  // column, the broken parent links name the issues. The transaction is refused when it
  // deletes other issues than these, so the history and payloads match what is gone.
  let deletedPayloads: unknown[] = [];
  let brokenLinks: BrokenTreeLinks | null = null;
  let issueIds: number[] = [];
  if (opts.mode === 'delete') {
    const rows = await db
      .select({ id: issue.id })
      .from(issue)
      .where(and(eq(issue.columnId, columnId), isNull(issue.deletedAt)));
    issueIds = rows.map((r) => r.id);
    if (opts.issueCount !== undefined && issueIds.length !== opts.issueCount) throw issuesChanged();
    brokenLinks = await readBrokenTreeLinks(issueIds);
    if (await projectEventWanted(projectId, 'issue.deleted'))
      deletedPayloads = await issuePayloads(await getIssues(issueIds));
  }

  const columnIssueIds = await db.transaction(async (tx) => {
    if (column.stateType === 'backlog') {
      // Serialize backlog deletions so concurrent requests cannot remove the last two.
      await tx
        .select({ id: project.id })
        .from(project)
        .where(eq(project.id, projectId))
        .for('update');
      const [{ count }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(projectColumn)
        .where(and(eq(projectColumn.projectId, projectId), eq(projectColumn.stateType, 'backlog')));
      if (count <= 1) throw new HttpError(400, 'The last backlog column cannot be deleted');
    }

    let rows: { id: number }[];
    if (opts.mode === 'move') {
      // Neither the WIP limit nor the closed-checklist rule is checked: a column with
      // many issues could then never be deleted.
      rows = await tx
        .update(issue)
        .set({ columnId: opts.targetColumnId, updatedAt: sql`now()` })
        .where(and(eq(issue.columnId, columnId), isNull(issue.deletedAt)))
        .returning({ id: issue.id });
      await tx
        .update(issue)
        .set({ columnId: opts.targetColumnId })
        .where(and(eq(issue.columnId, columnId), isNotNull(issue.deletedAt)));
    } else {
      const [fallback] = await tx
        .select({ id: projectColumn.id })
        .from(projectColumn)
        .where(and(eq(projectColumn.projectId, projectId), ne(projectColumn.id, columnId)))
        .orderBy(stateTypeOrder(projectColumn.stateType), projectColumn.position)
        .limit(1);
      if (!fallback) throw new HttpError(400, 'The last backlog column cannot be deleted');

      const now = new Date();
      rows = await tx
        .update(issue)
        .set({
          columnId: fallback.id,
          deletedAt: now,
          deletedByUserId: actorUserId ?? null,
          deletedByParentId: null,
        })
        .where(and(eq(issue.columnId, columnId), isNull(issue.deletedAt)))
        .returning({ id: issue.id });
      const read = new Set(issueIds);
      if (rows.length !== read.size || rows.some((r) => !read.has(r.id))) throw issuesChanged();
      if (issueIds.length > 0) {
        await tx
          .update(issue)
          .set({ parentId: null })
          .where(
            and(
              inArray(issue.parentId, issueIds),
              notInArray(issue.id, issueIds),
              isNull(issue.deletedAt),
            ),
          );
        await tx
          .update(issueActivity)
          .set({
            deletedAt: now,
            deletedByUserId: actorUserId ?? null,
            deletedWith: 'issue',
          })
          .where(
            and(
              inArray(issueActivity.issueId, issueIds),
              eq(issueActivity.kind, 'comment'),
              isNull(issueActivity.deletedAt),
            ),
          );
        await tx
          .update(issueAttachment)
          .set({
            deletedAt: now,
            deletedByUserId: actorUserId ?? null,
            deletedWithParent: true,
          })
          .where(
            and(inArray(issueAttachment.issueId, issueIds), isNull(issueAttachment.deletedAt)),
          );
        await tx
          .update(agentRun)
          .set({ status: 'canceled', finishedAt: now })
          .where(and(inArray(agentRun.issueId, issueIds), eq(agentRun.status, 'pending')));
      }
      await tx
        .update(issue)
        .set({ columnId: fallback.id })
        .where(and(eq(issue.columnId, columnId), isNotNull(issue.deletedAt)));
    }
    await tx.delete(projectColumn).where(eq(projectColumn.id, columnId));
    return rows.map((r) => r.id);
  });

  if (target) {
    await recordStatusChange(columnIssueIds, target.id);
    await recordActivityForIssues(
      columnIssueIds,
      { action: 'status', from: statusSide(column), to: statusSide(target) },
      actorUserId,
    );
    const moved = () => getIssues(columnIssueIds);
    await emitIssueEvents(projectId, 'issue.updated', moved, actorUserId);
    await emitIssueEvents(projectId, 'issue.state_changed', moved, actorUserId);
    await queueStatusRuns(columnIssueIds, target.id, actorUserId);
    for (const issueId of columnIssueIds) await pushLinkedIssueState(issueId, target.id);
  } else {
    if (brokenLinks) await recordBrokenTreeLinks(brokenLinks, actorUserId);
    await emitWebhookEvents(projectId, 'issue.deleted', async () => deletedPayloads, actorUserId);
  }
}
