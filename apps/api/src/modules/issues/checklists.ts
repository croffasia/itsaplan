import { db, issue, issueChecklist, issueChecklistItem, project, projectColumn } from '@repo/db';
import { and, asc, eq, inArray, ne, sql, type SQL } from 'drizzle-orm';
import { HttpError } from '#shared/lib';
import { listedOrder } from '#shared/reorder';
import { getProjectById } from '#modules/projects/service';
import { recordActivity, recordActivityEntries, rowSide } from './activity';

// Checklists on an issue: a list of steps too small to be subtasks of their own.
// An issue holds several checklists, each holding its items; both are ordered by
// position within their parent.
//
// Activity is recorded for the structural changes (a checklist or an item added,
// renamed or removed) but never for checking a box: a toggle is the most frequent
// write there is here, and logging it would bury the rest of the feed.

export interface ChecklistItemRow {
  id: number;
  content: string;
  done: boolean;
  position: number;
}

export interface ChecklistRow {
  id: number;
  title: string;
  position: number;
  items: ChecklistItemRow[];
}

// The DTO columns, shared by the reads and by the writes that return the row they
// changed.
const checklistColumns = {
  id: issueChecklist.id,
  title: issueChecklist.title,
  position: issueChecklist.position,
};

const itemColumns = {
  id: issueChecklistItem.id,
  content: issueChecklistItem.content,
  done: issueChecklistItem.done,
  position: issueChecklistItem.position,
};

// The issue a checklist belongs to and its title, which the activity entries for
// its items carry as their subject. Throws when there is no such checklist.
async function checklistContext(checklistId: number): Promise<{ issueId: number; title: string }> {
  const rows = await db
    .select({ issueId: issueChecklist.issueId, title: issueChecklist.title })
    .from(issueChecklist)
    .where(eq(issueChecklist.id, checklistId));
  if (!rows[0]) throw new HttpError(404, 'Checklist not found');
  return rows[0];
}

export const CHECKLIST_OPEN = 'checklist_open';

// The error for moving these issues into `columnId` while the target project requires
// closed checklists and one of them still has an open item, or null when the move may
// go ahead. Only an issue that enters the completed state is checked: one moving
// between two completed columns completes nothing. The check is off while the
// project's checklists are, since nobody could then tick the items.
//
// Returned rather than thrown for the same reason as wipLimitBreach: an automation
// leaves the issue where it is instead of failing the write that set it off.
export async function checklistGateBreach(
  projectId: number,
  issueIds: number[],
  columnId: number,
): Promise<HttpError | null> {
  if (issueIds.length === 0) return null;
  const [target] = await db
    .select({ stateType: projectColumn.stateType })
    .from(projectColumn)
    .where(eq(projectColumn.id, columnId));
  if (target?.stateType !== 'completed') return null;
  const gated = await getProjectById(projectId);
  if (!gated?.requireClosedChecklists || !gated.checklistsEnabled) return null;

  const rows = await db
    .select({
      issueId: issue.id,
      key: project.key,
      sequenceNumber: issue.sequenceNumber,
      title: issue.title,
      checklist: issueChecklist.title,
      content: issueChecklistItem.content,
    })
    .from(issueChecklistItem)
    .innerJoin(issueChecklist, eq(issueChecklist.id, issueChecklistItem.checklistId))
    .innerJoin(issue, eq(issue.id, issueChecklist.issueId))
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(
      and(
        inArray(issue.id, issueIds),
        eq(issueChecklistItem.done, false),
        ne(projectColumn.stateType, 'completed'),
      ),
    )
    .orderBy(
      asc(issue.sequenceNumber),
      asc(issueChecklist.position),
      asc(issueChecklistItem.position),
    );
  if (rows.length === 0) return null;

  const items = rows
    .map((row) => `${row.key}-${row.sequenceNumber} "${row.checklist}": ${row.content}`)
    .join('; ');
  // The body carries the blocked issues with their unfinished checklists, so a client can
  // let the person tick them and retry, and the issues of the request that may move.
  const blocked = new Map(rows.map((row) => [row.issueId, row]));
  const lists = await checklistsByIssue([...blocked.keys()]);
  const issues = [...blocked.values()].map((row) => ({
    id: row.issueId,
    identifier: `${row.key}-${row.sequenceNumber}`,
    title: row.title,
    checklists: (lists.get(row.issueId) ?? []).filter((list) =>
      list.items.some((item) => !item.done),
    ),
  }));
  return new HttpError(
    409,
    `Close the open checklist items first: ${items}`,
    CHECKLIST_OPEN,
    undefined,
    { columnId, issues, readyIds: issueIds.filter((id) => !blocked.has(id)) },
  );
}

// The issue a checklist hangs on, for the route guard that resolves it to a project.
export async function getChecklistIssueId(checklistId: number): Promise<number | null> {
  const rows = await db
    .select({ issueId: issueChecklist.issueId })
    .from(issueChecklist)
    .where(eq(issueChecklist.id, checklistId));
  return rows[0]?.issueId ?? null;
}

// The issue an item hangs on, through its checklist.
export async function getChecklistItemIssueId(itemId: number): Promise<number | null> {
  const rows = await db
    .select({ issueId: issueChecklist.issueId })
    .from(issueChecklistItem)
    .innerJoin(issueChecklist, eq(issueChecklist.id, issueChecklistItem.checklistId))
    .where(eq(issueChecklistItem.id, itemId));
  return rows[0]?.issueId ?? null;
}

// Every checklist of an issue with its items, both in display order.
export async function listChecklists(issueId: number): Promise<ChecklistRow[]> {
  return (await checklistsByIssue([issueId])).get(issueId) ?? [];
}

// The checklists of several issues, by issue. Two reads joined in memory rather than
// one row-multiplying join, so a checklist with no items still comes back.
export async function checklistsByIssue(issueIds: number[]): Promise<Map<number, ChecklistRow[]>> {
  const byIssue = new Map<number, ChecklistRow[]>();
  if (issueIds.length === 0) return byIssue;
  const lists = await db
    .select({ ...checklistColumns, issueId: issueChecklist.issueId })
    .from(issueChecklist)
    .where(inArray(issueChecklist.issueId, issueIds))
    .orderBy(asc(issueChecklist.position), asc(issueChecklist.id));
  if (lists.length === 0) return byIssue;

  const items = await db
    .select({
      id: issueChecklistItem.id,
      checklistId: issueChecklistItem.checklistId,
      content: issueChecklistItem.content,
      done: issueChecklistItem.done,
      position: issueChecklistItem.position,
    })
    .from(issueChecklistItem)
    .where(
      inArray(
        issueChecklistItem.checklistId,
        lists.map((list) => list.id),
      ),
    )
    .orderBy(asc(issueChecklistItem.position), asc(issueChecklistItem.id));

  const byChecklist = new Map<number, ChecklistItemRow[]>();
  for (const { checklistId, ...item } of items) {
    const bucket = byChecklist.get(checklistId);
    if (bucket) bucket.push(item);
    else byChecklist.set(checklistId, [item]);
  }
  for (const { issueId, ...list } of lists) {
    const row = { ...list, items: byChecklist.get(list.id) ?? [] };
    const bucket = byIssue.get(issueId);
    if (bucket) bucket.push(row);
    else byIssue.set(issueId, [row]);
  }
  return byIssue;
}

// The issue's checklists with their items, in the order checklistsByIssue gives, as a
// column of a query over issue. The board reads them to know before a move whether the
// project's rule on closed checklists would refuse it.
export const checklists = sql<ChecklistRow[]>`(
  SELECT coalesce(json_agg(json_build_object(
           'id', c.id, 'title', c.title, 'position', c.position,
           'items', (SELECT coalesce(json_agg(json_build_object(
                              'id', i.id, 'content', i.content, 'done', i.done, 'position', i.position)
                            ORDER BY i.position, i.id), '[]')
                       FROM ${issueChecklistItem} i WHERE i.checklist_id = c.id))
         ORDER BY c.position, c.id), '[]')
    FROM ${issueChecklist} c WHERE c.issue_id = ${issue}.id)`;

// Ticks the given items of the listed issues' checklists. An item outside them is
// refused, so a caller cannot reach another issue's checklist through this.
export async function tickChecklistItems(issueIds: number[], itemIds: number[]): Promise<void> {
  if (itemIds.length === 0) return;
  const owned = await db
    .select({ id: issueChecklistItem.id })
    .from(issueChecklistItem)
    .innerJoin(issueChecklist, eq(issueChecklist.id, issueChecklistItem.checklistId))
    .where(and(inArray(issueChecklistItem.id, itemIds), inArray(issueChecklist.issueId, issueIds)));
  if (owned.length !== new Set(itemIds).size)
    throw new HttpError(400, 'Checklist items must belong to the listed issues');
  await db
    .update(issueChecklistItem)
    .set({ done: true })
    .where(inArray(issueChecklistItem.id, itemIds));
}

export async function createChecklist(
  issueId: number,
  title: string,
  actorUserId?: string | null,
): Promise<ChecklistRow> {
  const [row] = await db
    .insert(issueChecklist)
    .values({
      issueId,
      title,
      // A sparse float, leaving room to insert between two rows without a renumber.
      position: sql<number>`(select coalesce(max(${issueChecklist.position}), 0) + 1000 from ${issueChecklist} where ${eq(issueChecklist.issueId, issueId)})`,
    })
    .returning(checklistColumns);

  await recordActivity(
    issueId,
    [{ action: 'checklist_add', to: rowSide(title, row.id) }],
    actorUserId,
  );
  return { ...row, items: [] };
}

export async function renameChecklist(
  checklistId: number,
  title: string,
  actorUserId?: string | null,
): Promise<ChecklistRow> {
  const previous = await checklistContext(checklistId);
  const [row] = await db
    .update(issueChecklist)
    .set({ title })
    .where(eq(issueChecklist.id, checklistId))
    .returning(checklistColumns);

  // Renaming to the title it already has is not a change worth a feed entry.
  if (previous.title !== title) {
    await recordActivity(
      previous.issueId,
      [
        {
          action: 'checklist_rename',
          from: rowSide(previous.title, checklistId),
          to: rowSide(title, checklistId),
        },
      ],
      actorUserId,
    );
  }
  return { ...row, items: await listItems(checklistId) };
}

// Deletes a checklist; its items go with it through the FK cascade. Returns false
// when there is no such checklist.
export async function deleteChecklist(
  checklistId: number,
  actorUserId?: string | null,
): Promise<boolean> {
  const [removed] = await db
    .delete(issueChecklist)
    .where(eq(issueChecklist.id, checklistId))
    .returning({ issueId: issueChecklist.issueId, title: issueChecklist.title });
  if (!removed) return false;

  await recordActivity(
    removed.issueId,
    [{ action: 'checklist_remove', from: rowSide(removed.title, checklistId) }],
    actorUserId,
  );
  return true;
}

// The position of each listed row: in the order given, 1000 apart like the rows appended
// after them, and below the lowest row in scope. A row the caller left out keeps its
// position, so it still sorts after the listed ones after an earlier reorder.
function sparseOrder(index: SQL, lowest: SQL, count: number): SQL {
  return sql`${lowest} - (${count} - (${index})) * 1000`;
}

// Sets the order of an issue's checklists to orderedIds. Ids that belong to another
// issue are not matched by the update, so they cannot be moved through it; ids the
// caller left out keep their position and sort after the ones it listed.
export async function reorderChecklists(
  issueId: number,
  orderedIds: number[],
): Promise<ChecklistRow[]> {
  const { position: index, listed } = listedOrder(issueChecklist.id, orderedIds);
  const scope = eq(issueChecklist.issueId, issueId);
  const lowest = sql`(
    select coalesce(min(${issueChecklist.position}), 0) from ${issueChecklist} where ${scope})`;
  await db
    .update(issueChecklist)
    .set({ position: sparseOrder(index, lowest, orderedIds.length) })
    .where(and(listed, scope));
  return listChecklists(issueId);
}

async function listItems(checklistId: number): Promise<ChecklistItemRow[]> {
  return db
    .select(itemColumns)
    .from(issueChecklistItem)
    .where(eq(issueChecklistItem.checklistId, checklistId))
    .orderBy(asc(issueChecklistItem.position), asc(issueChecklistItem.id));
}

export async function createChecklistItem(
  checklistId: number,
  content: string,
  actorUserId?: string | null,
): Promise<ChecklistItemRow> {
  const [row] = await createChecklistItems(checklistId, [{ content }], actorUserId);
  return row;
}

export async function createChecklistItems(
  checklistId: number,
  items: { content: string }[],
  actorUserId?: string | null,
): Promise<ChecklistItemRow[]> {
  return db.transaction(async (tx) => {
    // Serialize appends so concurrent batches occupy separate ordered ranges.
    const [checklist] = await tx
      .select({ issueId: issueChecklist.issueId, title: issueChecklist.title })
      .from(issueChecklist)
      .where(eq(issueChecklist.id, checklistId))
      .for('update');
    if (!checklist) throw new HttpError(404, 'Checklist not found');

    const [last] = await tx
      .select({ position: sql<number>`coalesce(max(${issueChecklistItem.position}), 0)` })
      .from(issueChecklistItem)
      .where(eq(issueChecklistItem.checklistId, checklistId));
    const rows = await tx
      .insert(issueChecklistItem)
      .values(
        items.map(({ content }, index) => ({
          checklistId,
          content,
          position: last.position + (index + 1) * 1000,
        })),
      )
      .returning(itemColumns);

    rows.sort((a, b) => a.position - b.position);
    await recordActivityEntries(
      rows.map((row) => ({
        issueId: checklist.issueId,
        event: {
          action: 'checklist_item_add',
          subject: rowSide(checklist.title, checklistId),
          to: rowSide(row.content, row.id),
        },
      })),
      actorUserId,
      tx,
    );
    return rows;
  });
}

export async function updateChecklistItem(
  itemId: number,
  patch: { content?: string; done?: boolean },
  actorUserId?: string | null,
): Promise<ChecklistItemRow> {
  // Both fields are optional, so a patch can carry neither. Drizzle rejects an
  // empty `set`, so read the item back instead of writing nothing.
  if (patch.content === undefined && patch.done === undefined) {
    const [current] = await db
      .select(itemColumns)
      .from(issueChecklistItem)
      .where(eq(issueChecklistItem.id, itemId));
    if (!current) throw new HttpError(404, 'Checklist item not found');
    return current;
  }

  // Only a new text is logged, so a toggle skips the read of the old one.
  const [previous] =
    patch.content === undefined
      ? []
      : await db
          .select({
            content: issueChecklistItem.content,
            checklistId: issueChecklistItem.checklistId,
          })
          .from(issueChecklistItem)
          .where(eq(issueChecklistItem.id, itemId));
  const [row] = await db
    .update(issueChecklistItem)
    .set(patch)
    .where(eq(issueChecklistItem.id, itemId))
    .returning(itemColumns);
  if (!row) throw new HttpError(404, 'Checklist item not found');

  if (previous && previous.content !== row.content) {
    const checklist = await checklistContext(previous.checklistId);
    await recordActivity(
      checklist.issueId,
      [
        {
          action: 'checklist_item_rename',
          subject: rowSide(checklist.title, previous.checklistId),
          from: rowSide(previous.content, itemId),
          to: rowSide(row.content, itemId),
        },
      ],
      actorUserId,
    );
  }
  return row;
}

export async function deleteChecklistItem(
  itemId: number,
  actorUserId?: string | null,
): Promise<boolean> {
  const [removed] = await db
    .delete(issueChecklistItem)
    .where(eq(issueChecklistItem.id, itemId))
    .returning({
      checklistId: issueChecklistItem.checklistId,
      content: issueChecklistItem.content,
    });
  if (!removed) return false;

  const checklist = await checklistContext(removed.checklistId);
  await recordActivity(
    checklist.issueId,
    [
      {
        action: 'checklist_item_remove',
        subject: rowSide(checklist.title, removed.checklistId),
        from: rowSide(removed.content, itemId),
      },
    ],
    actorUserId,
  );
  return true;
}

// Sets the order of a checklist's items, scoped to that checklist the same way
// reorderChecklists is scoped to its issue.
export async function reorderChecklistItems(
  checklistId: number,
  orderedIds: number[],
): Promise<ChecklistItemRow[]> {
  const { position: index, listed } = listedOrder(issueChecklistItem.id, orderedIds);
  const scope = eq(issueChecklistItem.checklistId, checklistId);
  const lowest = sql`(
    select coalesce(min(${issueChecklistItem.position}), 0) from ${issueChecklistItem}
    where ${scope})`;
  await db
    .update(issueChecklistItem)
    .set({ position: sparseOrder(index, lowest, orderedIds.length) })
    .where(and(listed, scope));
  return listItems(checklistId);
}
