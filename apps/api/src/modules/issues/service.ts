import {
  db,
  project as projectTable,
  issue,
  issueActivity,
  issueStatus,
  issueLabel,
  initiativeLabel,
  label,
  projectColumn,
  issueType,
  issueFieldValue,
  issueFieldOption,
  issueFieldMember,
  issueAttachment,
  issueKeyAlias,
  issueWorklog,
  agentRun,
  customField,
  initiative,
  cycle,
  team,
  issueLink,
  user,
  MAX_SUBTASK_DEPTH,
  lockIssueTree,
  parentLinkProblem,
  type DbExecutor,
} from '@repo/db';
import { alias, type SelectedFields } from 'drizzle-orm/pg-core';
import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { IssueQuery } from '#modules/agents/core/issue-query';
import { iso, num, numOrNull, shareLive, HttpError, storable } from '#shared/lib';
import type { ProjectRow } from '#modules/projects/service';
import { projectRefSql } from '#modules/teams/ref';
import { assertProjectFeature } from '#shared/access';
import {
  getCustomFieldById,
  type CustomFieldRow,
  type CustomFieldType,
  type MemberScope,
} from '#modules/custom-fields/service';
import {
  recordActivity,
  recordActivityEntries,
  textSide,
  logIssueUpdate,
  labelNames,
  actorId,
  isOutsideAuthor,
  type ActivityActor,
  userName,
  rowSide,
  type ActivityInput,
  type IssueSnapshot,
} from './activity';
import { autoWatchIssue } from './watchers';
import { checklistGateBreach, tickChecklistItems } from './checklists';
import { recordCycleChange } from './cycle-history';
import { recordStatusChange } from './status-history';
import { openEmbeddedAttachments } from '#modules/attachments/service';
import { notifyIssueChange, notifyTextMentions } from '#modules/notifications/service';
import { emitIssueEvent } from './webhook-payload';
import {
  getAssignTriggerAgent,
  getFieldTriggerAgent,
  isProjectAgent,
} from '#modules/agents/core/service';
import { reachesFromProject } from '#modules/initiatives/access';
import {
  FINISHED,
  TODAY,
  cycleStatus,
  getCycleRef,
  type CycleStatus,
} from '#modules/cycles/service';
import {
  assertAssignmentEligibility,
  getAssignmentEligibility,
  getMembership,
} from '#modules/members/service';
import { enqueueAgentRun } from '#modules/agents/core/run-queue';
import { runOrigin } from '#modules/agents/core/run-initiator';
import { queueStatusRuns } from '#modules/agents/schedules/issue-runs';
import { applySubtaskAutomation, type AutomationMove } from './automation';
import { pushLinkedIssueState } from '#modules/git/issue-sync';
import { attachExtensionSources, repositorySource } from './sources';
import { findIssueHits, matchContext, snippetOf, type IssueHitOptions } from './search';
import { assertWipLimit, columnAutoAssignee, wipLimitBreach } from '#modules/columns/service';

// Data access for issues and their per-issue data: labels, custom field values,
// and selected options. The human identifier (e.g. "MKT-42") is the project key
// plus the issue's project-scoped sequence number.

// Compact custom field value for the work items payload: the scalar value (null for
// select/multi_select and unset fields), the end of a datetime_range, and the
// selected option ids.
export interface IssueFieldValueEntry {
  fieldId: number;
  value: string | number | boolean | null;
  valueEnd: string | null;
  optionIds: number[];
  // The people a multi_member field holds; absent on every other type.
  userIds?: string[];
}

export interface IssueRow {
  id: number;
  projectId: number;
  // Project-scoped sequence number (the "42" in "MKT-42"). Used to address the
  // issue by its human number in URLs (/acme/issue/MKT-42).
  sequenceNumber: number;
  identifier: string;
  typeId: number | null;
  // The initiative this issue is linked to, expanded to id + title for rendering
  // and status for ordering the lanes of a board grouped by initiative, or null.
  initiative: { id: number; title: string; status: string } | null;
  // The cycle this issue is planned into, expanded to id + name for rendering and
  // status for filtering by the running or the upcoming ones, or null.
  cycle: { id: number; name: string; status: CycleStatus } | null;
  assigneeUserId: string | null;
  delegateUserId: string | null;
  createdByUserId: string | null;
  columnId: number;
  // The issue this one is a subtask of, or null when it stands on its own.
  parentId: number | null;
  title: string;
  description: string;
  priority: string | null;
  estimatePoints: number | null;
  estimateMinutes: number | null;
  // The time logged against the issue: the sum of its worklog entries, 0 when
  // nothing was logged.
  loggedMinutes: number;
  startDate: string | null;
  dueDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  // When the issue was archived (hidden from the board but kept), or null when it
  // is active. Set by the archive action or the worker's auto-archive sweep.
  archivedAt: string | null;
  // When the issue entered its current column, or createdAt when it has never changed
  // column. Lets the board show how long an issue has sat in its current state.
  statusSince: string;
  // Unguessable token for the public read-only share link, or null when the issue
  // is not shared.
  shareToken: string | null;
  // Whether that link exposes the issue in full (assignees, labels, custom fields,
  // activity) or only its title, description, state, type, priority, dates,
  // subtasks and links.
  shareExtended: boolean;
  // When the share link stops working, or null when it never does. A link past
  // its expiry reads as not shared (shareToken null) even before the sweep clears it.
  shareExpiresAt: string | null;
  labelIds: number[];
  initiativeLabelIds?: number[];
  // Custom field values set on this issue, one entry per field that has a scalar
  // value or selected options (unset fields are omitted). Included so the planner
  // UI can filter by custom fields without a per-issue fetch. Only the lists fill
  // it; a single issue carries it empty.
  fieldValues: IssueFieldValueEntry[];
  source: string | null;
}

// The columns of one issue row with everything set on it, as selectIssueRows reads them.
interface IssueRowParts {
  issue: typeof issue.$inferSelect;
  projectKey: string;
  initiative: { id: number; title: string; status: string } | null;
  cycle: {
    id: number;
    name: string;
    startDate: string;
    endDate: string;
    completedAt: Date | null;
    timezone: string;
  } | null;
  labelIds: number[];
  initiativeLabelIds?: number[];
  statusSince: Date;
  loggedMinutes: number;
  source: string | null;
  fieldValues?: StoredFieldValue[];
}

export function toIssueRow({
  issue: row,
  projectKey,
  cycle: planned,
  ...r
}: IssueRowParts): IssueRow {
  const shared = row.shareToken !== null && shareLive(row.shareExpiresAt);
  return {
    id: row.id,
    projectId: row.projectId,
    sequenceNumber: row.sequenceNumber,
    identifier: `${projectKey}-${row.sequenceNumber}`,
    typeId: row.typeId,
    initiative: r.initiative,
    cycle: planned && {
      id: planned.id,
      name: planned.name,
      status: cycleStatus(planned),
    },
    assigneeUserId: row.assigneeUserId,
    delegateUserId: row.delegateUserId,
    createdByUserId: row.createdByUserId,
    columnId: row.columnId,
    parentId: row.parentId,
    title: row.title,
    description: row.description,
    priority: row.priority,
    estimatePoints: numOrNull(row.estimatePoints),
    estimateMinutes: row.estimateMinutes,
    loggedMinutes: r.loggedMinutes,
    startDate: row.startDate,
    dueDate: row.dueDate,
    position: num(row.position),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    archivedAt: row.archivedAt ? iso(row.archivedAt) : null,
    statusSince: iso(r.statusSince),
    shareToken: shared ? row.shareToken : null,
    shareExtended: shared && row.shareExtended,
    shareExpiresAt: shared && row.shareExpiresAt ? iso(row.shareExpiresAt) : null,
    labelIds: r.labelIds,
    ...(r.initiativeLabelIds?.length && { initiativeLabelIds: r.initiativeLabelIds }),
    fieldValues: r.fieldValues ? toFieldValues(r.fieldValues) : [],
    source: r.source,
  };
}

// The subset of issue columns the change log diffs.
function snapshot(row: IssueRow): IssueSnapshot {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    columnId: row.columnId,
    typeId: row.typeId,
    initiativeId: row.initiative?.id ?? null,
    cycleId: row.cycle?.id ?? null,
    assigneeUserId: row.assigneeUserId,
    delegateUserId: row.delegateUserId,
    priority: row.priority,
    estimatePoints: row.estimatePoints,
    estimateMinutes: row.estimateMinutes,
    startDate: row.startDate,
    dueDate: row.dueDate,
  };
}

export async function listIssues(project: ProjectRow): Promise<IssueRow[]> {
  const rows = await activeIssueRows([project.id], { fieldValues });
  return attachExtensionSources(rows.map(toIssueRow));
}

// The active issues of several projects, each project's in its board order, with `extra`
// columns read in the same query.
export function activeIssueRows<T extends SelectedFields>(projectIds: number[], extra: T) {
  return (
    selectIssueRows({ ...extra, initiativeLabelIds })
      .where(
        and(
          inArray(issue.projectId, projectIds),
          isNull(issue.archivedAt),
          isNull(issue.deletedAt),
        ),
      )
      // Cards share a position after a move between columns; id keeps them in one order,
      // the same one list_issues gives for sort=position.
      .orderBy(issue.columnId, issue.position, issue.id)
  );
}

// The project's archived issues, newest archived first. The archive view lists
// these so an owner can restore one. Same per-issue data as the board.
export async function listArchivedIssues(project: ProjectRow): Promise<IssueRow[]> {
  const rows = await selectIssueRows({ fieldValues })
    .where(
      and(eq(issue.projectId, project.id), isNotNull(issue.archivedAt), isNull(issue.deletedAt)),
    )
    .orderBy(sql`${issue.archivedAt} desc`);
  return attachExtensionSources(rows.map(toIssueRow));
}

// A light issue result for search and list: the fields the command palette and the
// agent's search_issues / list_issues tools need to list and open a match. No
// description (which may embed large data URIs) and no field values, so the payload
// stays small.
export interface IssueSearchHit {
  id: number;
  sequenceNumber: number;
  identifier: string;
  title: string;
  columnId: number;
  column: { name: string; stateType: string; color: string };
  position: number;
  typeId: number | null;
  initiativeId: number | null;
  cycleId: number | null;
  parentId: number | null;
  parent: { id: number; identifier: string; title: string } | null;
  assigneeUserId: string | null;
  assignee: { name: string; image: string | null } | null;
  delegateUserId: string | null;
  priority: string | null;
  dueDate: string | null;
  estimatePoints: number | null;
  estimateMinutes: number | null;
  loggedMinutes: number;
  labelIds: number[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  statusSince: string;
  completedAt: string | null;
  source: string | null;
  // From a text search: the text around the match when the title lacks a query word.
  snippet: string | null;
}

// When an issue entered the completed state it is still in, read the way the
// analytics closings() read it: moves between completed columns are one stretch.
const completedAt = sql<Date | null>`(
  SELECT min(s.entered_at) FROM ${issueStatus} s
   WHERE s.issue_id = ${issue}.id
     AND s.state_type = 'completed'
     AND NOT EXISTS (
           SELECT 1 FROM ${issueStatus} p
            WHERE p.issue_id = s.issue_id
              AND p.state_type IS DISTINCT FROM 'completed'
              AND (p.entered_at, p.id) > (s.entered_at, s.id)))`.mapWith(issueStatus.enteredAt);

const statusSince = sql<Date>`coalesce(
  (SELECT s.entered_at FROM ${issueStatus} s WHERE s.issue_id = ${issue}.id AND s.left_at IS NULL),
  ${issue}.created_at)`.mapWith(issueStatus.enteredAt);
// float8, since the total of the entries can pass the int range.
const loggedMinutes = sql<number>`(
  SELECT coalesce(sum(w.minutes), 0)::float8 FROM ${issueWorklog} w WHERE w.issue_id = ${issue}.id)`;
const labelIds = sql<number[]>`array(
  SELECT l.label_id FROM ${issueLabel} l WHERE l.issue_id = ${issue}.id)`;

// A workspace initiative can hold labels of projects the issue reader cannot see.
const initiativeLabelIds = sql<number[]>`array(
  SELECT il.label_id FROM ${initiativeLabel} il
  JOIN ${label} l ON l.id = il.label_id
  WHERE il.initiative_id = ${issue}.initiative_id AND l.project_id = ${issue}.project_id)`;

// The issue_field_* rows of the issue, one entry per field that has any; toFieldValues
// shapes them.
interface StoredFieldValue {
  fieldId: number;
  valueText: string | null;
  valueNumber: number | null;
  valueBool: boolean | null;
  valueDate: string | null;
  valueDatetime: string | null;
  valueDatetimeEnd: string | null;
  valueUserId: string | null;
  optionIds: number[];
  userIds: string[];
}

export const fieldValues = sql<StoredFieldValue[]>`(
  SELECT coalesce(json_agg(json_build_object(
           'fieldId', f.field_id,
           'valueText', v.value_text, 'valueNumber', v.value_number, 'valueBool', v.value_bool,
           'valueDate', v.value_date, 'valueDatetime', v.value_datetime,
           'valueDatetimeEnd', v.value_datetime_end, 'valueUserId', v.value_user_id,
           'optionIds', array(SELECT o.option_id FROM ${issueFieldOption} o
                               WHERE o.issue_id = ${issue}.id AND o.field_id = f.field_id),
           'userIds', array(SELECT m.user_id FROM ${issueFieldMember} m
                             WHERE m.issue_id = ${issue}.id AND m.field_id = f.field_id))), '[]')
    FROM (SELECT field_id FROM ${issueFieldValue} WHERE issue_id = ${issue}.id
          UNION SELECT field_id FROM ${issueFieldOption} WHERE issue_id = ${issue}.id
          UNION SELECT field_id FROM ${issueFieldMember} WHERE issue_id = ${issue}.id) f
    LEFT JOIN ${issueFieldValue} v ON v.issue_id = ${issue}.id AND v.field_id = f.field_id)`;

// json_agg leaves a timestamp as text, so the datetimes are parsed back here.
function toFieldValues(rows: StoredFieldValue[]): IssueFieldValueEntry[] {
  return rows.map(({ fieldId, valueDatetime, valueDatetimeEnd, optionIds, userIds, ...v }) => ({
    fieldId,
    value: pickScalarValue({ ...v, valueDatetime: valueDatetime ? new Date(valueDatetime) : null }),
    valueEnd: valueDatetimeEnd ? iso(new Date(valueDatetimeEnd)) : null,
    optionIds,
    ...(userIds.length > 0 ? { userIds } : {}),
  }));
}

// An issue with everything set on it. Each subquery reads the outer issue row, so a list
// of issues is one query whatever it holds.
const issueRowColumns = {
  issue,
  projectKey: projectTable.key,
  initiative: { id: initiative.id, title: initiative.title, status: initiative.status },
  cycle: {
    id: cycle.id,
    name: cycle.name,
    startDate: cycle.startDate,
    endDate: cycle.endDate,
    completedAt: cycle.completedAt,
    timezone: cycle.timezone,
  },
  labelIds,
  statusSince,
  loggedMinutes,
  source: repositorySource,
};

// Issues as toIssueRow reads them, plus `extra` columns of the same query.
function selectIssueRows<T extends SelectedFields>(extra: T, executor: DbExecutor = db) {
  return executor
    .select({ ...issueRowColumns, ...extra })
    .from(issue)
    .innerJoin(projectTable, eq(projectTable.id, issue.projectId))
    .leftJoin(initiative, eq(initiative.id, issue.initiativeId))
    .leftJoin(cycle, eq(cycle.id, issue.cycleId));
}

const parentSequenceNumber = sql<number | null>`(
  SELECT p.sequence_number FROM ${issue} p WHERE p.id = ${issue}.parent_id AND p.project_id = ${issue}.project_id AND p.deleted_at IS NULL)`;
const parentTitle = sql<string | null>`(
  SELECT p.title FROM ${issue} p WHERE p.id = ${issue}.parent_id AND p.project_id = ${issue}.project_id AND p.deleted_at IS NULL)`;

interface IssueOrder {
  sort?: 'position' | 'updated' | 'created' | 'dueDate' | 'priority';
  dir?: 'asc' | 'desc';
}

// An unset or unknown priority ranks null, so it comes last in both directions.
const priorityRank = sql`case ${issue.priority}
  when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 end`;

const sortValues = {
  position: issue.position,
  updated: issue.updatedAt,
  created: issue.createdAt,
  dueDate: issue.dueDate,
  priority: priorityRank,
};

const recentFirst = [sql`${issue.updatedAt} desc`];

// id breaks ties in the same direction, so position asc matches the board and desc is its
// exact reverse.
function listOrder({ sort, dir }: IssueOrder, fallback: SQL[]): SQL[] {
  if (!sort) return fallback;
  const direction = dir === 'desc' ? sql`desc` : sql`asc`;
  return [sql`${sortValues[sort]} ${direction} nulls last`, sql`${issue.id} ${direction}`];
}

// Read from issue joined to projectColumn and, left, to user (the assignee).
const hitColumns = {
  id: issue.id,
  sequenceNumber: issue.sequenceNumber,
  typeId: issue.typeId,
  initiativeId: issue.initiativeId,
  cycleId: issue.cycleId,
  parentId: issue.parentId,
  assigneeUserId: issue.assigneeUserId,
  assignee: { name: user.name, image: user.image },
  delegateUserId: issue.delegateUserId,
  columnId: issue.columnId,
  column: {
    name: projectColumn.name,
    stateType: projectColumn.stateType,
    color: projectColumn.color,
  },
  position: issue.position,
  title: issue.title,
  priority: issue.priority,
  dueDate: issue.dueDate,
  estimatePoints: issue.estimatePoints,
  estimateMinutes: issue.estimateMinutes,
  loggedMinutes,
  archivedAt: issue.archivedAt,
  createdAt: issue.createdAt,
  updatedAt: issue.updatedAt,
  statusSince,
  completedAt,
  parentSequenceNumber,
  parentTitle,
  labelIds,
  source: repositorySource,
};

type HitRow = Omit<
  IssueSearchHit,
  | 'identifier'
  | 'parent'
  | 'archived'
  | 'createdAt'
  | 'updatedAt'
  | 'statusSince'
  | 'completedAt'
  | 'estimatePoints'
  | 'snippet'
> & {
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  statusSince: Date;
  completedAt: Date | null;
  parentSequenceNumber: number | null;
  parentTitle: string | null;
  estimatePoints: string | null;
  matchContext?: string | null;
};

function toHit(
  {
    archivedAt,
    createdAt,
    updatedAt,
    statusSince,
    completedAt,
    parentSequenceNumber,
    parentTitle,
    estimatePoints,
    matchContext,
    ...r
  }: HitRow,
  projectKey: string,
): IssueSearchHit {
  return {
    ...r,
    identifier: `${projectKey}-${r.sequenceNumber}`,
    // A parent is always in the issue's own project, so it carries the same key.
    parent:
      r.parentId !== null && parentSequenceNumber !== null && parentTitle !== null
        ? {
            id: r.parentId,
            identifier: `${projectKey}-${parentSequenceNumber}`,
            title: parentTitle,
          }
        : null,
    archived: archivedAt !== null,
    createdAt: iso(createdAt),
    updatedAt: iso(updatedAt),
    statusSince: iso(statusSince),
    completedAt: completedAt ? iso(completedAt) : null,
    estimatePoints: numOrNull(estimatePoints),
    snippet: matchContext ? snippetOf(matchContext) : null,
  };
}

type FieldFilters = Pick<
  IssueQuery,
  'assigneeUserId' | 'delegateUserId' | 'priority' | 'dueFrom' | 'dueTo'
> & {
  createdFrom?: Date;
  createdTo?: Date;
  updatedFrom?: Date;
  updatedTo?: Date;
};

// The exact filters list_issues and the cross-project list share.
function fieldConds(filters: FieldFilters): SQL[] {
  const conds: SQL[] = [];
  if (filters.assigneeUserId !== undefined)
    conds.push(
      filters.assigneeUserId === null
        ? isNull(issue.assigneeUserId)
        : eq(issue.assigneeUserId, filters.assigneeUserId),
    );
  if (filters.delegateUserId !== undefined)
    conds.push(
      filters.delegateUserId === null
        ? isNull(issue.delegateUserId)
        : eq(issue.delegateUserId, filters.delegateUserId),
    );
  if (filters.priority !== undefined)
    conds.push(
      filters.priority === null ? isNull(issue.priority) : eq(issue.priority, filters.priority),
    );
  // A null due date never falls in a range, so gte/lte alone exclude it.
  if (filters.dueFrom !== undefined) conds.push(gte(issue.dueDate, filters.dueFrom));
  if (filters.dueTo !== undefined) conds.push(lte(issue.dueDate, filters.dueTo));
  if (filters.createdFrom) conds.push(gte(issue.createdAt, filters.createdFrom));
  if (filters.createdTo) conds.push(lt(issue.createdAt, filters.createdTo));
  if (filters.updatedFrom) conds.push(gte(issue.updatedAt, filters.updatedFrom));
  if (filters.updatedTo) conds.push(lt(issue.updatedAt, filters.updatedTo));
  return conds;
}

// The rows of ids in that order. A row deleted since the search is left out.
function inOrderOf<T extends { id: number }>(ids: number[], rows: T[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

// Text search in one project, archived issues included: findIssueHits, where "KEY-42"
// matches only this project's key. scope as for findIssueHits.
export async function searchIssues(
  project: ProjectRow,
  query: string,
  opts: Omit<IssueHitOptions, 'perProjectLimit'>,
): Promise<IssueSearchHit[]> {
  const raw = storable(query.trim());
  const { ids, mode } = await findIssueHits([project.id], raw, opts);
  if (!ids.length) return [];
  const rows = await db
    .select({ ...hitColumns, matchContext: matchContext(raw, mode, opts.internalProjects) })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(inArray(issue.id, ids), isNull(issue.deletedAt)));
  const hits = inOrderOf(ids, rows).map((r) => toHit(r, project.key));
  return attachExtensionSources(hits);
}

// The filtered list (list_issues): every field set applies as an exact filter. Active
// issues only unless includeArchived.
export async function filterIssues(
  project: ProjectRow,
  filters: Omit<IssueQuery, 'query'> &
    IssueOrder & {
      ids?: number[];
      createdFrom?: Date;
      createdTo?: Date;
      updatedFrom?: Date;
      updatedTo?: Date;
      startingAfter?: number;
    },
  opts: { includeArchived?: boolean } = {},
): Promise<IssueSearchHit[]> {
  const conds: SQL[] = [eq(issue.projectId, project.id), isNull(issue.deletedAt)];
  if (!opts.includeArchived) conds.push(isNull(issue.archivedAt));

  if (filters.ids) conds.push(inArray(issue.id, filters.ids));
  // Exact filters, mirroring matchesIssue: undefined skips the filter, null matches
  // rows where the column is null, a value matches equality.
  if (filters.columnId !== undefined) conds.push(eq(issue.columnId, filters.columnId));
  if (filters.typeId !== undefined)
    conds.push(filters.typeId === null ? isNull(issue.typeId) : eq(issue.typeId, filters.typeId));
  if (filters.initiativeId !== undefined)
    conds.push(
      filters.initiativeId === null
        ? isNull(issue.initiativeId)
        : eq(issue.initiativeId, filters.initiativeId),
    );
  if (filters.cycleId !== undefined)
    conds.push(
      filters.cycleId === null ? isNull(issue.cycleId) : eq(issue.cycleId, filters.cycleId),
    );
  if (filters.parentId !== undefined)
    conds.push(
      filters.parentId === null ? isNull(issue.parentId) : eq(issue.parentId, filters.parentId),
    );
  conds.push(...fieldConds(filters));
  // labelIds is AND: the issue must carry every supplied label.
  for (const labelId of filters.labelIds ?? []) {
    conds.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(issueLabel)
          .where(and(eq(issueLabel.issueId, issue.id), eq(issueLabel.labelId, labelId))),
      ),
    );
  }

  if (filters.blocked) {
    const blocker = alias(issue, 'blocker');
    const blockerColumn = alias(projectColumn, 'blocker_column');
    conds.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(issueLink)
          .innerJoin(blocker, eq(blocker.id, issueLink.sourceIssueId))
          .innerJoin(blockerColumn, eq(blockerColumn.id, blocker.columnId))
          .where(
            and(
              eq(issueLink.targetIssueId, issue.id),
              eq(issueLink.kind, 'blocks'),
              isNull(blocker.archivedAt),
              isNull(blocker.deletedAt),
              notInArray(blockerColumn.stateType, ['completed', 'canceled']),
            ),
          ),
      ),
    );
  }

  const base = db
    .select(hitColumns)
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(...conds))
    .orderBy(...listOrder(filters, recentFirst))
    .$dynamic();
  let { limit } = filters;
  if (filters.startingAfter !== undefined) {
    const value = sortValues[filters.sort ?? 'updated'];
    const after = filters.dir === 'desc' ? sql`<` : sql`>`;
    const anchor = db
      .select({ id: issue.id, value: sql`${value}`.as('anchor_value') })
      .from(issue)
      .where(and(...conds, eq(issue.id, filters.startingAfter)))
      .as('anchor');

    // Keep the anchor as a sentinel to distinguish a missing anchor from the last page in one query.
    base.innerJoin(
      anchor,
      sql`${issue.id} = ${anchor.id}
        or ${value} ${after} ${anchor.value}
        or (${value} is null and ${anchor.value} is not null)
        or (${value} is not distinct from ${anchor.value} and ${issue.id} ${after} ${anchor.id})`,
    );
    if (limit !== undefined) limit += 1;
  }
  const rows = await (limit !== undefined ? base.limit(limit) : base);
  if (filters.startingAfter !== undefined) {
    if (rows.length === 0) throw new HttpError(400, 'Invalid startingAfter issue ID');
    rows.shift();
  }

  const hits = rows.map((r) => toHit(r, project.key));
  return attachExtensionSources(hits);
}

export interface CrossProjectIssueHit extends IssueSearchHit {
  projectId: number;
  projectRef: string;
  projectKey: string;
  projectName: string;
  teamName: string;
}

const crossProjectHitColumns = {
  ...hitColumns,
  projectId: projectTable.id,
  projectRef: projectRefSql,
  projectKey: projectTable.key,
  projectName: projectTable.name,
  teamName: team.name,
};

function toCrossProjectHit({
  projectId,
  projectRef,
  projectKey,
  projectName,
  teamName,
  ...r
}: HitRow & Omit<CrossProjectIssueHit, keyof IssueSearchHit>): CrossProjectIssueHit {
  return { ...toHit(r, projectKey), projectId, projectRef, projectKey, projectName, teamName };
}

// Text search across the given projects, archived issues included: findIssueHits, at
// most perProjectLimit hits from each project. "KEY-42" matches issue 42 of every
// listed project whose key is KEY, since a key is unique only within its team.
export async function searchIssuesInProjects(
  projectIds: number[],
  query: string,
  opts: IssueHitOptions & { perProjectLimit: number },
): Promise<CrossProjectIssueHit[]> {
  const raw = storable(query.trim());
  const { ids, mode } = await findIssueHits(projectIds, raw, opts);
  if (!ids.length) return [];
  const rows = await db
    .select({
      ...crossProjectHitColumns,
      matchContext: matchContext(raw, mode, opts.internalProjects),
    })
    .from(issue)
    .innerJoin(projectTable, eq(projectTable.id, issue.projectId))
    .innerJoin(team, eq(team.id, projectTable.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(inArray(issue.id, ids), isNull(issue.deletedAt)));
  const hits = inOrderOf(ids, rows).map(toCrossProjectHit);
  return attachExtensionSources(hits);
}

export const ISSUE_STATE_TYPES = [
  'backlog',
  'unstarted',
  'started',
  'completed',
  'canceled',
] as const;
export type IssueStateType = (typeof ISSUE_STATE_TYPES)[number];

type CrossProjectFilters = FieldFilters & {
  cycleIds?: number[];
  // In a cycle still running that ends between these days, both included.
  cycleEndFrom?: string;
  cycleEndTo?: string;
  parentIds?: number[];
  stateTypes?: IssueStateType[];
};

function crossProjectConds(
  projectIds: number[],
  filters: CrossProjectFilters,
  includeArchived = false,
): SQL[] {
  const conds: SQL[] = [
    inArray(issue.projectId, projectIds),
    isNull(issue.deletedAt),
    ...fieldConds(filters),
  ];
  if (!includeArchived) conds.push(isNull(issue.archivedAt));
  if (filters.cycleIds) conds.push(inArray(issue.cycleId, filters.cycleIds));
  if (filters.cycleEndFrom !== undefined || filters.cycleEndTo !== undefined) {
    const ending = db
      .select({ id: cycle.id })
      .from(cycle)
      .where(
        and(
          sql`not ${FINISHED} and ${cycle.startDate} <= ${TODAY}`,
          filters.cycleEndFrom === undefined ? undefined : gte(cycle.endDate, filters.cycleEndFrom),
          filters.cycleEndTo === undefined ? undefined : lte(cycle.endDate, filters.cycleEndTo),
        ),
      );
    conds.push(inArray(issue.cycleId, ending));
  }
  if (filters.parentIds) conds.push(inArray(issue.parentId, filters.parentIds));
  if (filters.stateTypes) conds.push(inArray(projectColumn.stateType, filters.stateTypes));
  return conds;
}

// The ids of the issues listIssuesInProjects matches, every one of them, for a count.
export async function issueIdsInProjects(
  projectIds: number[],
  filters: CrossProjectFilters,
): Promise<number[]> {
  if (!projectIds.length) return [];
  const rows = await db
    .select({ id: issue.id })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(and(...crossProjectConds(projectIds, filters)));
  return rows.map((row) => row.id);
}

// The filtered list over the given projects, most recently updated first unless a sort
// is chosen. The ids it takes (cycles, parents) are global, so they need no project to
// resolve against.
export async function listIssuesInProjects(
  projectIds: number[],
  filters: CrossProjectFilters & IssueOrder & { limit: number },
  opts: { includeArchived?: boolean } = {},
): Promise<CrossProjectIssueHit[]> {
  if (!projectIds.length) return [];
  const conds = crossProjectConds(projectIds, filters, opts.includeArchived);
  const rows = await db
    .select(crossProjectHitColumns)
    .from(issue)
    .innerJoin(projectTable, eq(projectTable.id, issue.projectId))
    .innerJoin(team, eq(team.id, projectTable.teamId))
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .leftJoin(user, eq(user.id, issue.assigneeUserId))
    .where(and(...conds))
    .orderBy(...listOrder(filters, recentFirst))
    .limit(filters.limit);
  const hits = rows.map(toCrossProjectHit);
  return attachExtensionSources(hits);
}

// Archives an issue: sets archived_at so it drops off the board and lists, keeping
// the row for restore. Idempotent (archiving an archived issue is a no-op re-stamp
// avoided by the archived_at guard). Records a feed entry. Returns the updated
// issue, or null if it does not exist. Archiving is reversible, so nothing the issue
// carries is dropped — the agents' conversation threads included.
export async function archiveIssue(
  id: number,
  actorUserId?: string | null,
): Promise<IssueRow | null> {
  const [row] = await db
    .update(issue)
    .set({ archivedAt: sql`now()` })
    .where(and(eq(issue.id, id), isNull(issue.archivedAt), isNull(issue.deletedAt)))
    .returning({ id: issue.id });
  if (!row) {
    // Either not found, or already archived. Distinguish so a missing issue 404s.
    return getIssue(id);
  }
  await recordActivity(id, [{ action: 'archived' }], actorUserId);
  const archived = await getIssue(id);
  if (archived) await emitIssueEvent('issue.updated', archived, actorUserId);
  return archived;
}

// Restores an archived issue back onto the board (archived_at -> null). Records a
// feed entry. Returns the updated issue, or null if it does not exist.
export async function restoreIssue(
  id: number,
  actorUserId?: string | null,
): Promise<IssueRow | null> {
  const [row] = await db
    .update(issue)
    .set({ archivedAt: null })
    .where(and(eq(issue.id, id), isNotNull(issue.archivedAt), isNull(issue.deletedAt)))
    .returning({ id: issue.id });
  if (!row) return getIssue(id);
  await recordActivity(id, [{ action: 'restored' }], actorUserId);
  const restored = await getIssue(id);
  if (restored) await emitIssueEvent('issue.updated', restored, actorUserId);
  return restored;
}

// The snapshot columns of an issue, without the labels and project key a full
// load reads. Used as the "before" state for the change-log diff, which
// needs only these columns, plus the project id the update's scope checks run
// against.
async function loadSnapshot(
  id: number,
): Promise<(IssueSnapshot & { projectId: number; parentId: number | null }) | null> {
  const rows = await db
    .select({
      id: issue.id,
      projectId: issue.projectId,
      parentId: issue.parentId,
      title: issue.title,
      description: issue.description,
      columnId: issue.columnId,
      typeId: issue.typeId,
      initiativeId: issue.initiativeId,
      cycleId: issue.cycleId,
      assigneeUserId: issue.assigneeUserId,
      delegateUserId: issue.delegateUserId,
      priority: issue.priority,
      estimatePoints: issue.estimatePoints,
      estimateMinutes: issue.estimateMinutes,
      startDate: issue.startDate,
      dueDate: issue.dueDate,
    })
    .from(issue)
    .where(and(eq(issue.id, id), isNull(issue.deletedAt)));
  const row = rows[0];
  return row ? { ...row, estimatePoints: numOrNull(row.estimatePoints) } : null;
}

export async function getIssue(id: number): Promise<IssueRow | null> {
  return (await getIssues([id]))[0] ?? null;
}

// Several issues at once, in no particular order. The per-issue enrichment is
// batched, so this costs what a single getIssue does however many ids it is given
// — which is what makes it worth using for the writes that touch two issues.
export async function getIssues(ids: number[], executor: DbExecutor = db): Promise<IssueRow[]> {
  if (ids.length === 0) return [];
  const rows = await selectIssueRows({}, executor).where(
    and(inArray(issue.id, ids), isNull(issue.deletedAt)),
  );
  return attachExtensionSources(rows.map(toIssueRow));
}

// Loads an issue by its project-scoped sequence number (the human number in a URL
// like /acme/issue/MKT-42). Returns null if the project has no issue with that
// number. Archived issues resolve too, so a link to one still opens, and so does the
// number of an issue that moved to another project — the row returned then carries
// its current project and identifier.
export async function getIssueBySequence(
  projectId: number,
  sequenceNumber: number,
): Promise<IssueRow | null> {
  const rows = await selectIssueRows({}).where(
    and(
      isNull(issue.deletedAt),
      or(
        and(eq(issue.projectId, projectId), eq(issue.sequenceNumber, sequenceNumber)),
        exists(
          db
            .select({ id: issueKeyAlias.issueId })
            .from(issueKeyAlias)
            .where(
              and(
                eq(issueKeyAlias.issueId, issue.id),
                eq(issueKeyAlias.projectId, projectId),
                eq(issueKeyAlias.sequenceNumber, sequenceNumber),
              ),
            ),
        ),
      ),
    ),
  );
  if (!rows[0]) return null;
  const [found] = await attachExtensionSources([toIssueRow(rows[0])]);
  return found;
}

// The project an issue belongs to, or null if the issue does not exist. Used by
// the access check on routes that address an issue by its own id.
export async function getIssueProjectId(id: number): Promise<number | null> {
  const rows = await db
    .select({ projectId: issue.projectId })
    .from(issue)
    .where(and(eq(issue.id, id), isNull(issue.deletedAt)));
  return rows[0]?.projectId ?? null;
}

export interface NewIssueInput {
  typeId?: number | null;
  initiativeId?: number | null;
  cycleId?: number | null;
  assigneeUserId?: string | null;
  delegateUserId?: string | null;
  columnId: number;
  parentId?: number | null;
  title: string;
  description?: string;
  priority?: string | null;
  estimatePoints?: number | null;
  estimateMinutes?: number | null;
  startDate?: string | null;
  dueDate?: string | null;
  labelIds?: number[];
}

// Explicit edits can keep an existing assignee. Imports omit unavailable assignments.
async function resolveIssueAssignee(
  projectId: number,
  assigneeUserId: string | null | undefined,
  currentAssigneeUserId?: string | null,
  skipUnavailable = false,
): Promise<string | null | undefined> {
  if (!assigneeUserId) return assigneeUserId;
  const eligibility = await getAssignmentEligibility(projectId, assigneeUserId);
  if (skipUnavailable && eligibility !== 'assignable') return undefined;
  assertAssignmentEligibility(eligibility, assigneeUserId === currentAssigneeUserId);
  return assigneeUserId;
}

async function assertDelegate(projectId: number, userId?: string | null): Promise<void> {
  if (userId && !(await isProjectAgent(projectId, userId)))
    throw new HttpError(400, 'Delegate must be an agent of this project');
}

// Enforces that a linked initiative is one the issue's project reaches for the person
// linking it (reachableFromProject). Only checks when set to a non-null value (clearing
// the link is always allowed). Throws 400 otherwise.
async function assertInitiative(
  projectId: number,
  initiativeId: number | null | undefined,
  actor: ActivityActor,
  headers?: Headers,
): Promise<void> {
  if (initiativeId == null) return;
  await assertProjectFeature(projectId, 'initiatives');
  if (!(await reachesFromProject(projectId, initiativeId, actorId(actor), headers))) {
    throw new HttpError(400, 'Initiative must be one of this workspace that you can see');
  }
}

// Enforces that a linked cycle belongs to the project or to its team and takes issues: a
// completed cycle is the record of what it delivered, so no issue is planned into it after
// the fact, unless the cycle itself was created after its end. Only checks when the link
// changes to a non-null value — clearing it, and keeping the cycle an issue is already on,
// stay allowed. Throws 400 otherwise.
async function assertCycle(
  projectId: number,
  cycleId: number | null | undefined,
  currentCycleId: number | null = null,
): Promise<void> {
  if (cycleId == null || cycleId === currentCycleId) return;
  await assertProjectFeature(projectId, 'cycles');
  const ref = await getCycleRef(cycleId);
  const owned =
    ref != null &&
    (ref.projectId === projectId ||
      (ref.teamId != null &&
        (await db.$count(
          projectTable,
          and(eq(projectTable.id, projectId), eq(projectTable.teamId, ref.teamId)),
        )) > 0));
  if (!ref || !owned) throw new HttpError(400, 'Cycle must belong to this project or its team');
  if (!ref.takesIssues) throw new HttpError(400, 'A completed cycle takes no new issues');
}

// Enforces that a column belongs to the issue's project — issue.column_id only
// requires the column to exist somewhere, so an issue could otherwise sit on
// another project's board. Throws 400 otherwise.
async function assertColumn(projectId: number, columnId: number | undefined): Promise<void> {
  if (columnId === undefined) return;
  const rows = await db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(and(eq(projectColumn.id, columnId), eq(projectColumn.projectId, projectId)));
  if (rows.length === 0) throw new HttpError(400, 'Column must belong to this project');
}

// Enforces that an issue type belongs to the issue's project. Only checks when set
// to a non-null value (clearing the type is always allowed). Throws 400 otherwise.
export async function assertIssueType(
  projectId: number,
  typeId: number | null | undefined,
): Promise<void> {
  if (typeId == null) return;
  const rows = await db
    .select({ id: issueType.id })
    .from(issueType)
    .where(and(eq(issueType.id, typeId), eq(issueType.projectId, projectId)));
  if (rows.length === 0) throw new HttpError(400, 'Issue type must belong to this project');
}

// A move can change either end of the link while a write waits for the tree lock.
async function lockAndCheckParent(
  tx: DbExecutor,
  projectId: number,
  issueId: number | null,
  parentId: number,
): Promise<void> {
  if (parentId === issueId) throw new HttpError(400, 'An issue cannot be its own parent');
  await lockIssueTree(tx, projectId);
  const ids = issueId == null ? [parentId] : [parentId, issueId];
  const rows = await tx
    .select({ id: issue.id })
    .from(issue)
    .where(and(inArray(issue.id, ids), eq(issue.projectId, projectId), isNull(issue.deletedAt)));
  if (rows.length !== ids.length) throw new HttpError(400, 'Parent must belong to this project');
  await assertTreeLink(issueId, parentId, tx);
}

// Rejects a link that puts the issue under one of its own subtasks, or the issue
// with its subtasks past MAX_SUBTASK_DEPTH. issueId is null for an issue being
// created. Throws 400.
export async function assertTreeLink(
  issueId: number | null,
  parentId: number | null | undefined,
  executor: DbExecutor = db,
): Promise<void> {
  if (parentId == null) return;
  const problem = await parentLinkProblem(issueId, parentId, executor);
  if (problem === 'cycle')
    throw new HttpError(400, 'An issue cannot become a subtask of its own subtask');
  if (problem === 'depth')
    throw new HttpError(400, `Subtasks can be nested at most ${MAX_SUBTASK_DEPTH} levels deep`);
}

// Enforces that every label belongs to the issue's project — the issue_label
// foreign key only requires the label to exist somewhere. Throws 400 otherwise.
export async function assertIssueLabels(projectId: number, labelIds?: number[]): Promise<void> {
  const ids = [...new Set(labelIds ?? [])];
  if (ids.length === 0) return;
  const rows = await db
    .select({ id: label.id })
    .from(label)
    .where(and(eq(label.projectId, projectId), inArray(label.id, ids)));
  if (rows.length !== ids.length) throw new HttpError(400, 'Labels must belong to this project');
}

// ISO 'YYYY-MM-DD' strings order correctly as plain strings. One date alone, or
// the two equal, is fine.
function assertDateOrder(startDate?: string | null, dueDate?: string | null) {
  if (startDate && dueDate && dueDate < startDate)
    throw new HttpError(400, 'Due date must not precede the start date');
}

// Atomic per-project sequence number (the "-42" in "MKT-42"): the UPDATE takes a
// row lock on project, so concurrent createIssue calls for the same project never
// hand out the same number.
export async function createIssue(
  project: ProjectRow,
  input: NewIssueInput,
  actor?: ActivityActor,
  opts?: {
    skipUnavailableAssignee?: boolean;
    skipWipLimit?: boolean;
    skipStatusRuns?: boolean;
    headers?: Headers;
  },
): Promise<IssueRow> {
  const actorUserId = actorId(actor);
  const requestedAssignee = await resolveIssueAssignee(
    project.id,
    input.assigneeUserId,
    undefined,
    opts?.skipUnavailableAssignee,
  );
  await assertDelegate(project.id, input.delegateUserId);
  await assertInitiative(project.id, input.initiativeId, actor, opts?.headers);
  await assertCycle(project.id, input.cycleId);
  await assertColumn(project.id, input.columnId);
  if (!opts?.skipWipLimit) await assertWipLimit(input.columnId);
  await assertIssueType(project.id, input.typeId);
  if (input.parentId != null) await assertProjectFeature(project.id, 'subtasks');
  assertDateOrder(input.startDate, input.dueDate);
  // Also checked by setIssueLabels below, but here it fails before the issue exists.
  await assertIssueLabels(project.id, input.labelIds);
  // A named but unresolved import assignee stays unassigned. Blank cells use the column default.
  const hasImportAssignee = opts?.skipUnavailableAssignee && input.assigneeUserId !== undefined;
  const assigneeUserId =
    requestedAssignee ??
    (hasImportAssignee ? null : await columnAutoAssignee(project.id, input.columnId));
  const { id: issueId, createdAt } = await db.transaction(async (tx) => {
    if (input.parentId != null) {
      await lockAndCheckParent(tx, project.id, null, input.parentId);
    }
    const [seqRow] = await tx
      .update(projectTable)
      .set({ nextSequence: sql`next_sequence + 1` })
      .where(eq(projectTable.id, project.id))
      .returning({ seq: sql<number>`next_sequence - 1` });
    const sequenceNumber = Number(seqRow.seq);
    const [posRow] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${issue.position}), 0) + 1000` })
      .from(issue)
      .where(eq(issue.columnId, input.columnId));
    const [row] = await tx
      .insert(issue)
      .values({
        projectId: project.id,
        sequenceNumber,
        typeId: input.typeId ?? null,
        initiativeId: input.initiativeId ?? null,
        cycleId: input.cycleId ?? null,
        assigneeUserId,
        delegateUserId: input.delegateUserId ?? null,
        createdByUserId: actorUserId ?? null,
        columnId: input.columnId,
        parentId: input.parentId ?? null,
        title: input.title,
        description: input.description ?? '',
        priority: input.priority ?? null,
        estimatePoints: input.estimatePoints == null ? null : String(input.estimatePoints),
        estimateMinutes: input.estimateMinutes ?? null,
        startDate: input.startDate ?? null,
        dueDate: input.dueDate ?? null,
        position: Number(posRow.pos),
      })
      .returning({ id: issue.id, createdAt: issue.createdAt });
    // The entry holds the text as filed, so the change log shows who wrote a field
    // that was never edited.
    await recordActivityEntries(
      [
        {
          issueId: row.id,
          event: {
            action: 'created',
            title: textSide(input.title),
            description: textSide(input.description ?? ''),
          },
        },
      ],
      actor,
      tx,
    );
    return row;
  });

  // The first stretch of the status history starts when the issue does, so the
  // entries of its creation fall inside it.
  await recordStatusChange([issueId], input.columnId, createdAt);
  if (input.cycleId != null) await recordCycleChange(issueId, null, input.cycleId);
  if (input.parentId != null) await recordParentChange(issueId, null, input.parentId, actor);
  // Suppress the label_changed event on creation — the initial labels are part of
  // the issue.created payload, so a separate change event would be redundant.
  if (input.labelIds?.length)
    await setIssueLabels(project.id, issueId, input.labelIds, actor, false);
  const created = (await getIssue(issueId))!;
  // The author follows what they filed; the assignee is subscribed by the
  // assignment notification below, the same as a later assignment does.
  await autoWatchIssue(project.id, issueId, [actorUserId]);
  await emitIssueEvent('issue.created', created, actor);
  // An issue created already delegated to an agent enqueues a run, the same as
  // delegating one later does.
  await enqueueDelegateRun(created, actor);
  if (!opts?.skipStatusRuns) await queueStatusRuns([issueId], input.columnId, actorUserId);
  // An issue created already assigned to a member notifies them, the same as
  // assigning one later does.
  if (created.assigneeUserId) {
    await notifyIssueChange({
      projectId: project.id,
      issueId,
      actorUserId: actorUserId ?? null,
      assignedUserId: created.assigneeUserId,
    });
  }
  // A description written on creation reaches the people it mentions, the same as
  // one written into an existing issue does.
  if (!isOutsideAuthor(actor))
    await notifyTextMentions({
      projectId: project.id,
      issueId,
      actorUserId: actorUserId ?? null,
      sourceActivityId: null,
      before: '',
      after: created.description,
    });
  return created;
}

// The identifiers ("MKT-42") of the given issues, for the activity entries of parent
// links. An id with no issue is absent from the map.
async function identifiers(ids: number[], executor: DbExecutor = db): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (ids.length === 0) return out;
  const rows = await executor
    .select({ id: issue.id, key: projectTable.key, seq: issue.sequenceNumber })
    .from(issue)
    .innerJoin(projectTable, eq(projectTable.id, issue.projectId))
    .where(inArray(issue.id, ids));
  for (const row of rows) out.set(row.id, `${row.key}-${row.seq}`);
  return out;
}

// Writes a parent change to the feeds of every issue it concerns: the subtask reads
// which parent it moved between, each parent reads the subtask it gained or lost.
export async function recordParentChange(
  childId: number,
  before: number | null,
  after: number | null,
  actor?: ActivityActor,
): Promise<void> {
  const names = await identifiers(
    [childId, before, after].filter((id): id is number => id !== null),
  );
  const child = rowSide(names.get(childId), childId);
  const parentSide = (id: number | null) => rowSide(id === null ? null : names.get(id), id);
  const entries: { issueId: number; event: ActivityInput }[] = [
    {
      issueId: childId,
      event: { action: 'parent', from: parentSide(before), to: parentSide(after) },
    },
  ];
  if (before !== null)
    entries.push({
      issueId: before,
      event: { action: 'subtask_remove', from: child },
    });
  if (after !== null)
    entries.push({
      issueId: after,
      event: { action: 'subtask_add', to: child },
    });
  await recordActivityEntries(entries, actor);
}

// The parent links a delete breaks among the issues that stay: a parent that loses a
// subtask, a subtask that loses its parent.
export interface BrokenTreeLinks {
  entries: { issueId: number; event: ActivityInput }[];
  orphanIds: number[];
}

// Read before the delete, while the deleted rows can still be named.
export async function readBrokenTreeLinks(
  issueIds: number[],
  executor: DbExecutor = db,
): Promise<BrokenTreeLinks> {
  if (issueIds.length === 0) return { entries: [], orphanIds: [] };
  const gone = new Set(issueIds);
  const [removed, orphans, names] = await Promise.all([
    executor
      .select({ id: issue.id, parentId: issue.parentId })
      .from(issue)
      .where(inArray(issue.id, issueIds)),
    executor
      .select({ id: issue.id, parentId: issue.parentId })
      .from(issue)
      .where(
        and(
          inArray(issue.parentId, issueIds),
          notInArray(issue.id, issueIds),
          isNull(issue.deletedAt),
        ),
      ),
    identifiers(issueIds, executor),
  ]);
  const side = (id: number) => rowSide(names.get(id), id);
  const entries: BrokenTreeLinks['entries'] = [];
  for (const row of removed)
    if (row.parentId !== null && !gone.has(row.parentId))
      entries.push({
        issueId: row.parentId,
        event: { action: 'subtask_delete', from: side(row.id) },
      });
  for (const row of orphans)
    entries.push({ issueId: row.id, event: { action: 'parent', from: side(row.parentId!) } });
  return { entries, orphanIds: orphans.map((row) => row.id) };
}

// Writes the links readBrokenTreeLinks found, once the issues are deleted. A subtask
// left without its parent changed, so it is also sent as issue.updated.
export async function recordBrokenTreeLinks(
  links: BrokenTreeLinks,
  actor?: ActivityActor,
): Promise<void> {
  await recordActivityEntries(links.entries, actor);
  for (const row of await getIssues(links.orphanIds))
    await emitIssueEvent('issue.updated', row, actor);
}

export interface IssuePatch {
  columnId?: number;
  position?: number;
  typeId?: number | null;
  parentId?: number | null;
  initiativeId?: number | null;
  cycleId?: number | null;
  assigneeUserId?: string | null;
  delegateUserId?: string | null;
  title?: string;
  description?: string;
  priority?: string | null;
  estimatePoints?: number | null;
  estimateMinutes?: number | null;
  startDate?: string | null;
  dueDate?: string | null;
}

function openInCycle(projectId: number, cycleId: number) {
  const columns = db
    .select({ id: projectColumn.id })
    .from(projectColumn)
    .where(
      and(
        eq(projectColumn.projectId, projectId),
        notInArray(projectColumn.stateType, ['completed', 'canceled']),
      ),
    );
  return and(
    eq(issue.cycleId, cycleId),
    isNull(issue.archivedAt),
    inArray(issue.columnId, columns),
  );
}

// opts.onlyIfColumnId makes the write conditional: it applies only while the
// issue still sits in that column, so an automation acting on a state it read
// earlier cannot overwrite a concurrent move. A failed guard writes nothing and
// returns the current row.
//
// opts.skipIfMoveRefused does the same for a move the column refuses (a hard WIP
// limit, checklists that must be closed first): the move is dropped instead of
// throwing. Automations set it, because they run after the write that triggered
// them — a throw there would report a move that already succeeded as failed, and
// abort the rest of the batch the automation is working through.
export async function updateIssue(
  id: number,
  patch: IssuePatch,
  actor?: ActivityActor,
  opts?: {
    onlyIfColumnId?: number;
    // Return null when skipped so transfers count only issues they moved.
    onlyIfOpenInCycle?: number;
    onlyIfDescription?: string;
    skipIfMoveRefused?: boolean;
    skipAutoAssignee?: boolean;
    // Appended with every issue the subtask automations move because of this update.
    automationMoves?: AutomationMove[];
    headers?: Headers;
  },
): Promise<IssueRow | null> {
  const before = await loadSnapshot(id);
  if (!before) return null;

  // A move to another project can make the transfer target invalid before assertCycle.
  if (opts?.onlyIfOpenInCycle != null && before.cycleId !== opts.onlyIfOpenInCycle) return null;

  // Each date is checked against the effective other one: a patch sets one date
  // and leaves the stored value of the other in force.
  assertDateOrder(
    patch.startDate !== undefined ? patch.startDate : before.startDate,
    patch.dueDate !== undefined ? patch.dueDate : before.dueDate,
  );
  const requestedAssignee = await resolveIssueAssignee(
    before.projectId,
    patch.assigneeUserId,
    before.assigneeUserId,
  );
  await assertDelegate(before.projectId, patch.delegateUserId);
  await assertInitiative(before.projectId, patch.initiativeId, actor, opts?.headers);
  await assertCycle(before.projectId, patch.cycleId, before.cycleId);
  await assertColumn(before.projectId, patch.columnId);
  const movedToColumnId =
    patch.columnId !== undefined && patch.columnId !== before.columnId ? patch.columnId : null;
  // Only a move into a different column consumes capacity, so re-saving an issue
  // that already sits in a full column is never refused.
  if (movedToColumnId !== null) {
    const breach =
      (await wipLimitBreach(movedToColumnId)) ??
      (await checklistGateBreach(before.projectId, [id], movedToColumnId));
    if (breach && !opts?.skipIfMoveRefused) throw breach;
    if (breach) return getIssue(id);
  }
  await assertIssueType(before.projectId, patch.typeId);
  if (patch.parentId != null) await assertProjectFeature(before.projectId, 'subtasks');

  // Saved actions resolve automatic assignment before checking the confirmed effect.
  const autoAssignee =
    !opts?.skipAutoAssignee && movedToColumnId !== null && patch.assigneeUserId === undefined
      ? await columnAutoAssignee(before.projectId, movedToColumnId)
      : null;

  const set: Partial<typeof issue.$inferInsert> = {};
  if (patch.columnId !== undefined) set.columnId = patch.columnId;
  if (patch.position !== undefined) set.position = patch.position;
  if (patch.typeId !== undefined) set.typeId = patch.typeId;
  if (patch.parentId !== undefined) set.parentId = patch.parentId;
  if (patch.initiativeId !== undefined) set.initiativeId = patch.initiativeId;
  if (patch.cycleId !== undefined) set.cycleId = patch.cycleId;
  if (requestedAssignee !== undefined) set.assigneeUserId = requestedAssignee;
  else if (autoAssignee) set.assigneeUserId = autoAssignee;
  if (patch.delegateUserId !== undefined) set.delegateUserId = patch.delegateUserId;
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.priority !== undefined) set.priority = patch.priority;
  if (patch.estimatePoints !== undefined)
    set.estimatePoints = patch.estimatePoints == null ? null : String(patch.estimatePoints);
  if (patch.estimateMinutes !== undefined) set.estimateMinutes = patch.estimateMinutes;
  if (patch.startDate !== undefined) set.startDate = patch.startDate;
  if (patch.dueDate !== undefined) set.dueDate = patch.dueDate;

  const changed = Object.keys(set).length > 0;
  if (changed) {
    set.updatedAt = sql`now()` as unknown as Date;
    const guard = and(
      eq(issue.id, id),
      isNull(issue.deletedAt),
      opts?.onlyIfColumnId == null ? undefined : eq(issue.columnId, opts.onlyIfColumnId),
      opts?.onlyIfOpenInCycle == null
        ? undefined
        : openInCycle(before.projectId, opts.onlyIfOpenInCycle),
      opts?.onlyIfDescription === undefined
        ? undefined
        : eq(issue.description, opts.onlyIfDescription),
    );
    const updated = await db.transaction(async (tx) => {
      if (patch.parentId != null) {
        await lockAndCheckParent(tx, before.projectId, id, patch.parentId);
      }
      return tx.update(issue).set(set).where(guard).returning({ id: issue.id });
    });
    if (updated.length === 0) return opts?.onlyIfOpenInCycle == null ? getIssue(id) : null;
  }
  const after = await getIssue(id);
  if (after) {
    const afterSnapshot = snapshot(after);
    if (before.columnId !== afterSnapshot.columnId)
      await recordStatusChange([id], afterSnapshot.columnId);
    await logIssueUpdate(before, afterSnapshot, actor);
    await recordCycleChange(id, before.cycleId, afterSnapshot.cycleId);
    if (before.parentId !== after.parentId)
      await recordParentChange(id, before.parentId, after.parentId, actor);
    if (changed) {
      await emitIssueEvent('issue.updated', after, actor);
      // Granular events fire in addition to issue.updated when their field changed.
      if (before.assigneeUserId !== after.assigneeUserId)
        await emitIssueEvent('issue.assigned', after, actor);
      if (before.delegateUserId !== after.delegateUserId) await enqueueDelegateRun(after, actor);
      if (before.columnId !== after.columnId) {
        await emitIssueEvent('issue.state_changed', after, actor);
        await queueStatusRuns([id], after.columnId, actorId(actor));
        await applySubtaskAutomation(after, actor, opts?.automationMoves ?? []);
        await pushLinkedIssueState(id, after.columnId);
      }
    }
  }
  return after;
}

// If an issue's new delegate is an agent that reacts to delegation, queue a run so it
// can act on the issue. Skipped when the agent delegated to itself (an agent setting
// itself off). The run is executed later — by the poller or by the agent's runner —
// so the write is never blocked on it.
async function enqueueDelegateRun(after: IssueRow, actor?: ActivityActor): Promise<void> {
  const delegate = after.delegateUserId;
  if (!delegate || delegate === actorId(actor)) return;
  const agent = await getAssignTriggerAgent(after.projectId, delegate, actorId(actor));
  if (!agent) return;
  await enqueueAgentRun({
    agentId: agent.id,
    projectId: after.projectId,
    issueId: after.id,
    sourceActivityId: null,
    ...(await runOrigin(actorId(actor))),
    prompt: `Work item ${after.identifier}: "${after.title}" has been delegated to you. Review it and take the appropriate next step.`,
    delaySeconds: agent.delegationDelaySec,
  });
}

// Soft-deletes an issue, moving it to the project trash together with its active
// comments and attachments. Already-deleted comments and attachments stay as their own
// trash entries. Pending agent runs for the issue are canceled.
// Returns true if the issue was soft-deleted, false if not found or already deleted.
export async function deleteIssue(
  issueId: number,
  actorUserId?: string | null,
  opts?: { deletedByParentId?: number | null },
): Promise<boolean> {
  const deleted = await getIssue(issueId);
  if (!deleted) return false;
  const now = new Date();
  const outcome = await db.transaction(async (tx) => {
    await lockIssueTree(tx, deleted.projectId);
    const [target] = await tx
      .select({ id: issue.id })
      .from(issue)
      .where(
        and(eq(issue.id, issueId), eq(issue.projectId, deleted.projectId), isNull(issue.deletedAt)),
      )
      .for('update');
    if (!target) return null;
    if (opts?.deletedByParentId == null) {
      const [activeSubtask] = await tx
        .select({ id: issue.id })
        .from(issue)
        .where(
          and(
            eq(issue.parentId, issueId),
            eq(issue.projectId, deleted.projectId),
            isNull(issue.deletedAt),
          ),
        )
        .limit(1);
      if (activeSubtask) {
        throw new HttpError(
          409,
          'Choose what happens to the subtasks: cascade, detach or reassign',
        );
      }
    }
    const links = opts?.deletedByParentId == null ? await readBrokenTreeLinks([issueId], tx) : null;
    await tx
      .update(issue)
      .set({
        deletedAt: now,
        deletedByUserId: actorUserId ?? null,
        deletedByParentId: opts?.deletedByParentId ?? null,
      })
      .where(and(eq(issue.id, issueId), isNull(issue.deletedAt)));
    await tx
      .update(issueActivity)
      .set({
        deletedAt: now,
        deletedByUserId: actorUserId ?? null,
        deletedWith: 'issue',
      })
      .where(
        and(
          eq(issueActivity.issueId, issueId),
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
      .where(and(eq(issueAttachment.issueId, issueId), isNull(issueAttachment.deletedAt)));
    await tx
      .update(agentRun)
      .set({ status: 'canceled', finishedAt: now })
      .where(and(eq(agentRun.issueId, issueId), eq(agentRun.status, 'pending')));
    return { links };
  });
  if (!outcome) return false;
  if (outcome.links) await recordBrokenTreeLinks(outcome.links, actorUserId);
  await emitIssueEvent('issue.deleted', deleted, actorUserId);
  return true;
}

// Replaces the issue's full label set (not an add/remove diff) and logs the
// added/removed labels to the activity feed. projectId is the issue's project: a
// label outside it is rejected before anything is written.
export async function setIssueLabels(
  projectId: number,
  issueId: number,
  labelIds: number[],
  actor?: ActivityActor,
  emitEvent = true,
): Promise<void> {
  await assertIssueLabels(projectId, labelIds);
  const beforeRows = await db
    .select({ labelId: issueLabel.labelId })
    .from(issueLabel)
    .where(eq(issueLabel.issueId, issueId));
  const before = beforeRows.map((r) => r.labelId);
  const next = [...new Set(labelIds)];

  await db.delete(issueLabel).where(eq(issueLabel.issueId, issueId));
  if (next.length) {
    await db
      .insert(issueLabel)
      .values(next.map((labelId) => ({ issueId, labelId })))
      .onConflictDoNothing();
  }

  const added = next.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !next.includes(x));

  // A label change is an edit of the issue, and sorting by "recently updated" has
  // to place it accordingly.
  if (added.length > 0 || removed.length > 0) {
    await db
      .update(issue)
      .set({ updatedAt: sql`now()` })
      .where(eq(issue.id, issueId));
  }

  const names = await labelNames(projectId, [...added, ...removed]);
  const events: ActivityInput[] = [];
  for (const labelId of added)
    events.push({ action: 'label_add', to: rowSide(names.get(labelId), labelId) });
  for (const labelId of removed)
    events.push({ action: 'label_remove', from: rowSide(names.get(labelId), labelId) });
  await recordActivity(issueId, events, actor);

  if (emitEvent && (added.length > 0 || removed.length > 0)) {
    const issueRow = await getIssue(issueId);
    if (issueRow) {
      const named = (ids: number[]) => ids.map((id) => ({ id, name: names.get(id) ?? null }));
      await emitIssueEvent('issue.label_changed', issueRow, actor, {
        labelChange: { added: named(added), removed: named(removed) },
      });
    }
  }
}

// --- Bulk actions ----------------------------------------------------------------
// Board multi-select applies one change to many issues at once. Each of these runs
// the single-issue operation per id in the request, so the per-issue side effects
// (activity feed, webhooks, delegate runs) still fire, but the client makes one
// request and refetches the board once instead of N times.

// The issues a bulk request names: by id, or by the number in their key (42 in MKT-42).
export interface IssueSelection {
  by: 'id' | 'number';
  values: number[];
}

// A key of another project is dropped here, as an id of another project is by
// issuesInProject.
export function issueSelection(
  projectKey: string,
  body: { ids?: number[]; keys?: string[] },
): IssueSelection {
  if (body.ids && body.keys) throw new HttpError(400, 'Send ids or keys, not both');
  if (body.ids) return { by: 'id', values: body.ids };
  if (!body.keys) throw new HttpError(400, 'Send ids or keys');
  const prefix = `${projectKey}-`;
  return {
    by: 'number',
    values: body.keys
      .filter((key) => key.startsWith(prefix))
      .map((key) => Number(key.slice(prefix.length))),
  };
}

// The ids of the selected issues that belong to this project (active or archived). The
// bulk routes are project-scoped by their guard; filtering here drops any issue of
// another project, so a bulk action can never reach across projects.
export async function issuesInProject(
  projectId: number,
  { by, values }: IssueSelection,
): Promise<number[]> {
  if (values.length === 0) return [];
  const column = by === 'id' ? issue.id : issue.sequenceNumber;
  const rows = await db
    .select({ id: issue.id })
    .from(issue)
    .where(and(eq(issue.projectId, projectId), isNull(issue.deletedAt), inArray(column, values)))
    .orderBy(column);
  return rows.map((r) => r.id);
}

// One issue of this project, for a request that names it in `<field>Id` or `<field>Key`.
export async function issueIdInProject(
  project: { id: number; key: string },
  field: 'from' | 'to',
  id: number | null | undefined,
  key: string | undefined,
): Promise<number> {
  if ((id === undefined) === (key === undefined))
    throw new HttpError(400, `Send ${field}Id or ${field}Key`);
  const selection = issueSelection(
    project.key,
    typeof id === 'number' ? { ids: [id] } : { keys: [key!] },
  );
  const [found] = await issuesInProject(project.id, selection);
  if (found === undefined) throw new HttpError(404, 'Issue not found');
  return found;
}

// Moves a cycle's unfinished issues of the given projects — the ones outside a completed
// or canceled column — to another cycle, or off any cycle when targetCycleId is null. What
// the cycle finished stays on it, so it keeps recording what it delivered. Runs the
// single-issue update per issue, so each move lands in the feed like a hand-made
// one. Returns how many issues moved.
export async function transferCycleIssues(
  projectIds: number[],
  cycleId: number,
  targetCycleId: number | null,
  actorUserId?: string | null,
): Promise<number> {
  if (targetCycleId === cycleId) throw new HttpError(400, 'Target cycle must be a different cycle');
  for (const projectId of projectIds) await assertCycle(projectId, targetCycleId);

  const rows = await db
    .select({ id: issue.id })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(
      and(
        eq(issue.cycleId, cycleId),
        inArray(issue.projectId, projectIds),
        isNull(issue.archivedAt),
        isNull(issue.deletedAt),
        notInArray(projectColumn.stateType, ['completed', 'canceled']),
      ),
    );
  let moved = 0;
  for (const row of rows) {
    const updated = await updateIssue(row.id, { cycleId: targetCycleId }, actorUserId, {
      onlyIfOpenInCycle: cycleId,
    });
    if (updated) moved++;
  }
  return moved;
}

// Applies the same patch to every listed issue. Returns how many were updated.
export async function bulkUpdateIssues(
  projectId: number,
  selection: IssueSelection,
  patch: IssuePatch,
  actorUserId?: string | null,
  headers?: Headers,
): Promise<number> {
  const valid = await issuesInProject(projectId, selection);
  // The whole batch is checked against the limit and the checklists before any of it
  // is written: per-issue checks inside the loop would move issues until one was
  // refused, leaving the move half-applied. The column is checked first so
  // the WIP message never names a column outside this project.
  if (patch.columnId !== undefined) {
    await assertColumn(projectId, patch.columnId);
    const incoming = await countEnteringColumn(valid, patch.columnId);
    if (incoming > 0) await assertWipLimit(patch.columnId, incoming);
    const gate = await checklistGateBreach(projectId, valid, patch.columnId);
    if (gate) throw gate;
  }
  // Same reason as the WIP check: an inactive assignee that only some of the issues
  // already hold would refuse the rest after the first ones were written.
  const eligibility =
    patch.assigneeUserId && valid.length > 0
      ? await getAssignmentEligibility(projectId, patch.assigneeUserId)
      : 'assignable';
  if (patch.assigneeUserId && eligibility === 'inactive') {
    const [{ changing }] = await db
      .select({ changing: sql<number>`count(*)::int` })
      .from(issue)
      .where(
        and(
          inArray(issue.id, valid),
          or(isNull(issue.assigneeUserId), ne(issue.assigneeUserId, patch.assigneeUserId)),
        ),
      );
    assertAssignmentEligibility(eligibility, changing === 0);
  } else {
    assertAssignmentEligibility(eligibility);
  }
  for (const id of valid) await updateIssue(id, patch, actorUserId, { headers });
  return valid.length;
}

// Ticks the given checklist items, then moves the issues to the column: the confirm
// step of the dialog the web opens when a move into a completed column is refused for
// open items. The move runs the usual checks, so an item added meanwhile still refuses
// it, and the ticks stay. Returns how many issues were updated.
export async function completeIssues(
  projectId: number,
  selection: IssueSelection,
  columnId: number,
  itemIds: number[],
  actorUserId?: string | null,
): Promise<number> {
  await assertColumn(projectId, columnId);
  const valid = await issuesInProject(projectId, selection);
  await tickChecklistItems(valid, itemIds);
  return bulkUpdateIssues(projectId, { by: 'id', values: valid }, { columnId }, actorUserId);
}

// How many of the listed issues are not already in the target column — the ones a
// move would actually add to it.
async function countEnteringColumn(ids: number[], columnId: number): Promise<number> {
  if (ids.length === 0) return 0;
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(issue)
    .where(and(inArray(issue.id, ids), ne(issue.columnId, columnId)));
  return count;
}

// Adds the given labels to every listed issue, keeping each issue's existing
// labels. An issue that already carries all of them is left untouched. Returns how
// many issues changed.
export async function bulkAddLabels(
  projectId: number,
  selection: IssueSelection,
  labelIds: number[],
  actorUserId?: string | null,
): Promise<number> {
  const add = [...new Set(labelIds)];
  await assertIssueLabels(projectId, add);
  const valid = await issuesInProject(projectId, selection);
  if (add.length === 0 || valid.length === 0) return 0;

  const rows = await db
    .select({ issueId: issueLabel.issueId, labelId: issueLabel.labelId })
    .from(issueLabel)
    .where(inArray(issueLabel.issueId, valid));
  const current = new Map<number, number[]>();
  for (const r of rows) {
    let list = current.get(r.issueId);
    if (!list) current.set(r.issueId, (list = []));
    list.push(r.labelId);
  }

  let changed = 0;
  for (const id of valid) {
    const have = current.get(id) ?? [];
    const missing = add.filter((l) => !have.includes(l));
    if (missing.length === 0) continue;
    await setIssueLabels(projectId, id, [...have, ...missing], actorUserId);
    changed++;
  }
  return changed;
}

// Archives the issues issuesInProject returned. Returns how many were archived
// (already-archived issues re-stamp to a no-op and still count).
export async function bulkArchiveIssues(
  ids: number[],
  actorUserId?: string | null,
): Promise<number> {
  for (const id of ids) await archiveIssue(id, actorUserId);
  return ids.length;
}

// Soft-deletes the issues and all of their active subtasks in one transaction,
// tagging each cascaded subtask with its top-most deleted root so restoring or
// purging the root handles its whole subtree without leaving invisible orphans.
export async function deleteIssuesWithCascade(
  projectId: number,
  issueIds: number[],
  actorUserId?: string | null,
): Promise<{ deleted: number }> {
  const uniqueIds = [...new Set(issueIds)];
  if (uniqueIds.length === 0) return { deleted: 0 };
  const now = new Date();
  const outcome = await db.transaction(async (tx) => {
    await lockIssueTree(tx, projectId);
    const activeTargets = await tx
      .select({ id: issue.id })
      .from(issue)
      .where(
        and(eq(issue.projectId, projectId), inArray(issue.id, uniqueIds), isNull(issue.deletedAt)),
      )
      .for('update');
    if (activeTargets.length === 0) return null;
    const targetIds = activeTargets.map((r) => r.id);

    const treeRows = (await tx.execute(sql`
      WITH RECURSIVE tree(id, root_id) AS (
        SELECT id, id FROM ${issue}
        WHERE project_id = ${projectId}
          AND deleted_at IS NULL
          AND id IN (${sql.join(
            targetIds.map((id) => sql`${id}`),
            sql`, `,
          )})
        UNION
        SELECT i.id, t.root_id FROM ${issue} i
        JOIN tree t ON i.parent_id = t.id
        WHERE i.project_id = ${projectId}
          AND i.deleted_at IS NULL
      )
      SELECT id, root_id AS "rootId" FROM tree
    `)) as unknown as { id: number; rootId: number }[];

    const descendantSet = new Set(treeRows.filter((r) => r.rootId !== r.id).map((r) => r.id));
    let roots = targetIds.filter((id) => !descendantSet.has(id));
    if (roots.length === 0) roots = [targetIds[0]!];
    const rootSet = new Set(roots);

    const childrenByRoot = new Map<number, number[]>();
    const assigned = new Set<number>(roots);
    for (const row of treeRows) {
      if (assigned.has(row.id) || !rootSet.has(row.rootId)) continue;
      assigned.add(row.id);
      let list = childrenByRoot.get(row.rootId);
      if (!list) childrenByRoot.set(row.rootId, (list = []));
      list.push(row.id);
    }

    const allIds = [...assigned];
    await tx
      .select({ id: issue.id })
      .from(issue)
      .where(and(inArray(issue.id, allIds), isNull(issue.deletedAt)))
      .for('update');

    const links = await readBrokenTreeLinks(allIds, tx);
    const snapshots = await getIssues(allIds, tx);

    await tx
      .update(issue)
      .set({
        deletedAt: now,
        deletedByUserId: actorUserId ?? null,
        deletedByParentId: null,
      })
      .where(and(inArray(issue.id, roots), isNull(issue.deletedAt)));

    for (const [rootId, childIds] of childrenByRoot) {
      await tx
        .update(issue)
        .set({
          deletedAt: now,
          deletedByUserId: actorUserId ?? null,
          deletedByParentId: rootId,
        })
        .where(and(inArray(issue.id, childIds), isNull(issue.deletedAt)));
    }

    await tx
      .update(issueActivity)
      .set({
        deletedAt: now,
        deletedByUserId: actorUserId ?? null,
        deletedWith: 'issue',
      })
      .where(
        and(
          inArray(issueActivity.issueId, allIds),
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
      .where(and(inArray(issueAttachment.issueId, allIds), isNull(issueAttachment.deletedAt)));
    await tx
      .update(agentRun)
      .set({ status: 'canceled', finishedAt: now })
      .where(and(inArray(agentRun.issueId, allIds), eq(agentRun.status, 'pending')));

    return { deleted: targetIds.length, links, snapshots };
  });

  if (!outcome) return { deleted: 0 };
  await recordBrokenTreeLinks(outcome.links, actorUserId);
  for (const snapshot of outcome.snapshots) {
    await emitIssueEvent('issue.deleted', snapshot, actorUserId);
  }
  return { deleted: outcome.deleted };
}

// Soft-deletes the issues issuesInProject returned.
export async function bulkDeleteIssues(
  ids: number[],
  actorUserId: string | null,
): Promise<{ deleted: number }> {
  for (const id of ids) await deleteIssue(id, actorUserId);
  return { deleted: ids.length };
}

// --- Custom field values on an issue ---------------------------------------------

export interface IssueFieldValueRow {
  fieldId: number;
  name: string;
  fieldType: CustomFieldType;
  value: string | number | boolean | null;
  // The end of a datetime_range as an ISO datetime; null for every other type.
  valueEnd: string | null;
  optionIds: number[];
  // The people a multi_member field holds; absent on every other type.
  userIds?: string[];
}

function pickScalarValue(row: {
  valueText: string | null;
  valueNumber: string | number | null;
  valueBool: boolean | null;
  valueDate: string | null;
  valueDatetime: Date | null;
  valueUserId: string | null;
}): string | number | boolean | null {
  if (row.valueUserId != null) return row.valueUserId;
  if (row.valueText != null) return row.valueText;
  if (row.valueNumber != null) return Number(row.valueNumber);
  if (row.valueBool != null) return row.valueBool;
  if (row.valueDate != null) return row.valueDate;
  if (row.valueDatetime != null) return iso(row.valueDatetime);
  return null;
}

// The fields of the issue's project that apply to it (the project-wide ones plus
// its type's own), each joined with whatever value has been set for it (null if
// unset).
export async function getIssueFieldValues(issueId: number): Promise<IssueFieldValueRow[]> {
  const rows = await db
    .select({
      fieldId: customField.id,
      name: customField.name,
      fieldType: customField.fieldType,
      valueText: issueFieldValue.valueText,
      valueNumber: issueFieldValue.valueNumber,
      valueBool: issueFieldValue.valueBool,
      valueDate: issueFieldValue.valueDate,
      valueDatetime: issueFieldValue.valueDatetime,
      valueDatetimeEnd: issueFieldValue.valueDatetimeEnd,
      valueUserId: issueFieldValue.valueUserId,
    })
    .from(issue)
    .innerJoin(
      customField,
      and(
        eq(customField.projectId, issue.projectId),
        or(isNull(customField.issueTypeId), eq(customField.issueTypeId, issue.typeId)),
      ),
    )
    .leftJoin(
      issueFieldValue,
      and(eq(issueFieldValue.fieldId, customField.id), eq(issueFieldValue.issueId, issue.id)),
    )
    .where(eq(issue.id, issueId))
    .orderBy(customField.position);

  const optionRows = await db
    .select({ fieldId: issueFieldOption.fieldId, optionId: issueFieldOption.optionId })
    .from(issueFieldOption)
    .where(eq(issueFieldOption.issueId, issueId));
  const optionsByField = new Map<number, number[]>();
  for (const r of optionRows) {
    let list = optionsByField.get(r.fieldId);
    if (!list) optionsByField.set(r.fieldId, (list = []));
    list.push(r.optionId);
  }

  const memberRows = await db
    .select({ fieldId: issueFieldMember.fieldId, userId: issueFieldMember.userId })
    .from(issueFieldMember)
    .where(eq(issueFieldMember.issueId, issueId));
  const membersByField = new Map<number, string[]>();
  for (const r of memberRows) {
    let list = membersByField.get(r.fieldId);
    if (!list) membersByField.set(r.fieldId, (list = []));
    list.push(r.userId);
  }

  return rows.map((row) => ({
    fieldId: row.fieldId,
    name: row.name,
    fieldType: row.fieldType as CustomFieldType,
    value: pickScalarValue(row),
    valueEnd: row.valueDatetimeEnd ? iso(row.valueDatetimeEnd) : null,
    optionIds: optionsByField.get(row.fieldId) ?? [],
    ...(row.fieldType === 'multi_member' && { userIds: membersByField.get(row.fieldId) ?? [] }),
  }));
}

// A value is an acceptable url field value when it parses as an absolute
// http(s) URL. Other schemes (mailto:, javascript:, file:) are rejected.
function isHttpUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'http:' || url.protocol === 'https:';
}

// Checked here, not in the schema: one `value` carries every field type.
function parseDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  if (typeof value === 'string') {
    const day = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value) return value;
  }
  throw new HttpError(400, "Date must be a calendar day, 'YYYY-MM-DD'");
}

// A datetime value on the way in: an ISO datetime string, or null when unset.
// Anything else (a number, a date-only string, unparseable text) is rejected: a
// value without a time of day would land on midnight UTC, which is another day
// for most readers.
function parseDatetime(value: unknown): Date | null {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') throw new HttpError(400, 'Invalid datetime');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) throw new HttpError(400, 'Invalid datetime');
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new HttpError(400, 'Invalid datetime');
  return date;
}

// Enforces that a member field holds someone the project offers for it: a member of
// the project, and within the field's scope — the people only, the agents only, or
// both. An agent's bot user also holds a project_member row, so the scope decides.
async function assertFieldMember(
  projectId: number,
  scope: MemberScope | null,
  userId: string,
): Promise<void> {
  const isAgent = await isProjectAgent(projectId, userId);
  if (scope === 'agents') {
    if (!isAgent) throw new HttpError(400, 'This field takes an agent of this project');
    return;
  }
  if (!(await getMembership(projectId, userId)) || (scope === 'humans' && isAgent)) {
    throw new HttpError(400, 'This field takes a member of this project');
  }
}

// If the issue's new value for a member field is an agent that reacts to that field,
// queue a run so it can act on the issue. Skipped when the agent set itself. The run
// is executed later, so the write is never blocked on it.
async function enqueueFieldRun(
  projectId: number,
  issueId: number,
  field: CustomFieldRow,
  userId: string,
  actorUserId: string | null | undefined,
): Promise<void> {
  if (userId === actorUserId) return;
  const agent = await getFieldTriggerAgent(projectId, userId, field.id, actorUserId ?? null);
  if (!agent) return;
  const row = await getIssue(issueId);
  if (!row) return;
  await enqueueAgentRun({
    agentId: agent.id,
    projectId,
    issueId,
    sourceActivityId: null,
    ...(await runOrigin(actorUserId)),
    trigger: 'field',
    prompt: `Work item ${row.identifier}: "${row.title}" now has you as its "${field.name}". Review it and take the appropriate next step.`,
    delaySeconds: agent.delaySec,
  });
}

// Tells the person put into a member field about it and subscribes them to the issue,
// the way an assignee is told. An agent is skipped: its bot user reads no inbox, and
// its own trigger is what starts it.
async function notifyFieldMember(
  projectId: number,
  issueId: number,
  userId: string,
  activityId: number | null,
  actorUserId: string | null | undefined,
): Promise<void> {
  if (await isProjectAgent(projectId, userId)) return;
  await notifyIssueChange({
    projectId,
    issueId,
    actorUserId: actorUserId ?? null,
    assignedUserId: userId,
    assignedActivityId: activityId,
  });
}

// The user id a member field currently holds on an issue, null when it is unset.
async function fieldMemberUserId(issueId: number, fieldId: number): Promise<string | null> {
  const [row] = await db
    .select({ valueUserId: issueFieldValue.valueUserId })
    .from(issueFieldValue)
    .where(and(eq(issueFieldValue.issueId, issueId), eq(issueFieldValue.fieldId, fieldId)));
  return row?.valueUserId ?? null;
}

// The text a markdown field currently holds on an issue, empty when it is unset.
async function fieldMarkdown(issueId: number, fieldId: number): Promise<string> {
  const [row] = await db
    .select({ valueText: issueFieldValue.valueText })
    .from(issueFieldValue)
    .where(and(eq(issueFieldValue.issueId, issueId), eq(issueFieldValue.fieldId, fieldId)));
  return row?.valueText ?? '';
}

// Sets one field's value on one issue. projectId is the issue's project: the field
// is resolved inside it, so a field id belonging to another project does not match.
// For select/multi_select fields, pass optionIds (replaces the full selection); for a
// multi_member field, userIds (replaces everyone it holds); for every other field
// type, pass value matching the field's type. A datetime_range takes its end in
// valueEnd.
export async function setIssueFieldValue(
  projectId: number,
  issueId: number,
  fieldId: number,
  input: {
    value?: string | number | boolean | null;
    valueEnd?: string | null;
    optionIds?: number[];
    userIds?: string[];
  },
  actor?: ActivityActor,
): Promise<void> {
  const actorUserId = actorId(actor);
  const field = await getCustomFieldById(projectId, fieldId);
  if (!field) throw new HttpError(404, 'Custom field not found');

  // A url field stores its value as text but must hold a valid http(s) URL.
  if (field.fieldType === 'url' && typeof input.value === 'string' && input.value !== '') {
    if (!isHttpUrl(input.value)) throw new HttpError(400, 'Invalid URL');
  }
  // A number field must be a finite number; the value column is numeric.
  if (field.fieldType === 'number' && input.value != null && input.value !== '') {
    if (!Number.isFinite(Number(input.value))) throw new HttpError(400, 'Invalid number');
  }
  const memberUserId =
    field.fieldType === 'member' && typeof input.value === 'string' && input.value !== ''
      ? input.value
      : null;
  if (memberUserId) await assertFieldMember(projectId, field.memberScope, memberUserId);

  // The markdown a field held before this write, so only the mentions the write
  // adds reach anyone.
  const previousMarkdown =
    field.fieldType === 'markdown' ? await fieldMarkdown(issueId, fieldId) : '';

  // Who the member field held before this write. A write that sets the same person
  // again starts no run and tells nobody.
  const previousMemberUserId =
    field.fieldType === 'member' ? await fieldMemberUserId(issueId, fieldId) : null;

  // The display-ready new value logged to the activity feed: option value names for
  // select/multi_select, the raw value for everything else. loggedId is the row that
  // value names — the chosen option, the chosen member — so the entry reads as data
  // like every other one. A multi_select names several rows and keeps its text.
  let loggedValue: string | null;
  let loggedId: number | string | null = null;
  // The people a multi_member write adds: each is checked like a member field's one
  // before anything is written, and told afterwards.
  let addedMembers: string[] = [];

  if (field.fieldType === 'multi_member') {
    const next = [...new Set(input.userIds ?? [])];
    const before = (
      await db
        .select({ userId: issueFieldMember.userId })
        .from(issueFieldMember)
        .where(and(eq(issueFieldMember.issueId, issueId), eq(issueFieldMember.fieldId, fieldId)))
    ).map((row) => row.userId);
    addedMembers = next.filter((userId) => !before.includes(userId));
    for (const userId of addedMembers)
      await assertFieldMember(projectId, field.memberScope, userId);

    await db
      .delete(issueFieldMember)
      .where(and(eq(issueFieldMember.issueId, issueId), eq(issueFieldMember.fieldId, fieldId)));
    if (next.length) {
      await db
        .insert(issueFieldMember)
        .values(next.map((userId) => ({ issueId, fieldId, userId })));
    }
    const names = await Promise.all(next.map((userId) => userName(userId)));
    loggedValue = names.length ? names.join(', ') : null;
    loggedId = next.length === 1 ? next[0] : null;
  } else if (field.fieldType === 'select' || field.fieldType === 'multi_select') {
    const optionIds = input.optionIds ?? [];
    // An option must be one of this field's own: the issue_field_option foreign key
    // only requires it to exist somewhere. Resolved before the delete so a rejected
    // request leaves the current selection untouched.
    const names = optionIds.map((optionId) => {
      const option = field.options.find((o) => o.id === optionId);
      if (!option) throw new HttpError(400, 'Option does not belong to this field');
      return option.value;
    });

    await db
      .delete(issueFieldOption)
      .where(and(eq(issueFieldOption.issueId, issueId), eq(issueFieldOption.fieldId, fieldId)));
    if (optionIds.length) {
      await db
        .insert(issueFieldOption)
        .values(optionIds.map((optionId) => ({ issueId, fieldId, optionId })));
    }
    loggedValue = names.length ? names.join(', ') : null;
    loggedId = optionIds.length === 1 ? optionIds[0] : null;
  } else {
    // The value column matching the field's type; the others stay NULL. Both the
    // insert and the on-conflict update write only that one column.
    let column: Partial<typeof issueFieldValue.$inferInsert>;
    switch (field.fieldType) {
      case 'number':
        column = { valueNumber: input.value == null ? null : String(input.value) };
        break;
      case 'boolean':
        column = { valueBool: input.value == null ? null : Boolean(input.value) };
        break;
      case 'date':
        column = { valueDate: parseDate(input.value) };
        break;
      case 'member':
        column = { valueUserId: memberUserId };
        break;
      case 'datetime':
        column = { valueDatetime: parseDatetime(input.value), valueDatetimeEnd: null };
        break;
      case 'datetime_range': {
        const start = parseDatetime(input.value);
        const end = parseDatetime(input.valueEnd);
        if (end && !start) throw new HttpError(400, 'Range end needs a start');
        if (start && end && end <= start) {
          throw new HttpError(400, 'Range end must be after its start');
        }
        column = { valueDatetime: start, valueDatetimeEnd: end };
        break;
      }
      default:
        column = { valueText: (input.value as string) ?? null };
    }
    await db
      .insert(issueFieldValue)
      .values({ issueId, fieldId, ...column })
      .onConflictDoUpdate({
        target: [issueFieldValue.issueId, issueFieldValue.fieldId],
        set: column,
      });
    const value = input.value;
    if (value == null || value === '') {
      loggedValue = null;
    } else if (field.fieldType === 'member') {
      loggedValue = await userName(memberUserId);
      loggedId = memberUserId;
    } else if (field.fieldType === 'boolean') {
      loggedValue = value ? 'true' : 'false';
    } else if (field.fieldType === 'datetime_range' && input.valueEnd) {
      loggedValue = `${String(value)} — ${input.valueEnd}`;
    } else {
      loggedValue = String(value);
    }
  }

  const [entry] = await recordActivity(
    issueId,
    [
      {
        action: 'field',
        subject: rowSide(field.name, field.id),
        to: rowSide(loggedValue, loggedId),
      },
    ],
    actor,
  );

  if (memberUserId && memberUserId !== previousMemberUserId) addedMembers = [memberUserId];
  for (const userId of addedMembers) {
    await enqueueFieldRun(projectId, issueId, field, userId, actorUserId);
    await notifyFieldMember(projectId, issueId, userId, entry?.id ?? null, actorUserId);
  }

  // A markdown field is written in the same editor as the description: it opens the files it
  // embeds and reaches the people it mentions the same way.
  if (field.fieldType !== 'markdown') return;
  const markdown = typeof input.value === 'string' ? input.value : '';
  await openEmbeddedAttachments(issueId, markdown);
  if (!isOutsideAuthor(actor)) {
    await notifyTextMentions({
      projectId,
      issueId,
      actorUserId,
      sourceActivityId: entry?.id ?? null,
      before: previousMarkdown,
      after: markdown,
    });
  }
}
