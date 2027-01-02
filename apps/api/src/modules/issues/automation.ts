import { db, issue, projectColumn } from '@repo/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getProjectById, getSubtaskAutomationSettings } from '#modules/projects/service';
import { subtasksInProject } from './subtasks';
import { updateIssue, type IssueRow } from './service';
import type { ActivityActor } from './activity';
import type { AutomationMoveResponse } from './model';

// The subtask automations a column change triggers, both off unless the project
// turns them on (modules/projects/service.ts), and while its subtasks are off. A closed
// issue is one sitting in a column whose stateType is 'completed' or 'canceled'.
//
// An issue in the middle of the hierarchy is both a subtask and a parent, so both
// rules apply to it. Each rule writes through updateIssue, so the moved issues get
// their own activity entries and webhooks — and re-enter this function, which
// carries a close up and down the hierarchy one level at a time. That does not
// loop: a rule skips an issue already closed, which is where the nested pass finds
// every issue it would move.
//
// Every issue a rule moves, on any level, is appended to `moved`, which the nested
// passes share, so the update that started the close can report all of them.

const CLOSED_STATE_TYPES = ['completed', 'canceled'];

export type AutomationMove = typeof AutomationMoveResponse.static;

export async function applySubtaskAutomation(
  after: IssueRow,
  actorUserId: ActivityActor | undefined,
  moved: AutomationMove[],
): Promise<void> {
  const settings = await getSubtaskAutomationSettings(after.projectId);
  if (!settings.completeParent && !settings.closeSubtasks) return;
  if (!(await isClosedColumn(after.columnId))) return;
  if (!(await getProjectById(after.projectId))?.subtasksEnabled) return;

  if (settings.closeSubtasks) await closeSubtasks(after, actorUserId, moved);
  if (after.parentId !== null && settings.completeParent)
    await completeParent(after.parentId, after, actorUserId, moved);
}

// Moves the issue through updateIssue and records it when it landed in the column.
// A move refused by a WIP limit or an open checklist leaves the issue where it was.
async function moveByAutomation(
  issueId: number,
  columnId: number,
  actorUserId: ActivityActor | undefined,
  moved: AutomationMove[],
): Promise<void> {
  const result = await updateIssue(issueId, { columnId }, actorUserId, {
    skipIfMoveRefused: true,
    automationMoves: moved,
  });
  if (result?.columnId === columnId)
    moved.push({ id: result.id, identifier: result.identifier, columnId });
}

// Moves the issue's parent into the column the issue was just closed in, once every
// other subtask is closed too. Archived subtasks are off the board and do not hold
// the parent open; an archived parent is left where it is rather than brought back.
// An old import can leave a parent or a sibling in another project, whose columns
// differ: that parent is left alone, and that sibling does not hold the parent open.
// A parent already closed keeps its own column: the rule has nothing left to do.
async function completeParent(
  parentId: number,
  subtask: IssueRow,
  actorUserId: ActivityActor | undefined,
  moved: AutomationMove[],
): Promise<void> {
  const siblingColumnIds = (await subtasksInProject(subtask.projectId, parentId))
    .filter((s) => !s.archived && s.id !== subtask.id)
    .map((s) => s.columnId);
  const parentColumnId = await activeColumn(parentId, subtask.projectId);
  if (parentColumnId === null) return;
  const closed = await closedColumnIds([...siblingColumnIds, parentColumnId]);
  if (closed.has(parentColumnId)) return;
  if (siblingColumnIds.some((id) => !closed.has(id))) return;
  await moveByAutomation(parentId, subtask.columnId, actorUserId, moved);
}

// Moves the issue's still-open subtasks of its own project into the column it was
// just closed in.
async function closeSubtasks(
  parent: IssueRow,
  actorUserId: ActivityActor | undefined,
  moved: AutomationMove[],
): Promise<void> {
  const subtasks = (await subtasksInProject(parent.projectId, parent.id)).filter(
    (s) => !s.archived,
  );
  const closed = await closedColumnIds(subtasks.map((s) => s.columnId));
  for (const subtask of subtasks)
    if (!closed.has(subtask.columnId))
      await moveByAutomation(subtask.id, parent.columnId, actorUserId, moved);
}

async function isClosedColumn(columnId: number): Promise<boolean> {
  return (await closedColumnIds([columnId])).has(columnId);
}

// The subset of the given column ids whose stateType counts as closed.
async function closedColumnIds(columnIds: number[]): Promise<Set<number>> {
  const ids = [...new Set(columnIds)];
  if (ids.length === 0) return new Set();
  const rows = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(
      and(inArray(projectColumn.id, ids), inArray(projectColumn.stateType, CLOSED_STATE_TYPES)),
    );
  return new Set(rows.map((r) => r.id));
}

// The issue's column, or null when it is gone, archived or outside the project.
async function activeColumn(issueId: number, projectId: number): Promise<number | null> {
  const [row] = await db
    .select({ columnId: issue.columnId })
    .from(issue)
    .where(and(eq(issue.id, issueId), eq(issue.projectId, projectId), isNull(issue.archivedAt)));
  return row?.columnId ?? null;
}
