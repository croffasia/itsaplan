import type { IssueRow } from '#modules/issues/service';
import type { ColumnRow } from '#modules/columns/service';
import { dayIn, todayIn } from '#modules/cycles/service';

// Server-side copy of the view filter engine. The web app (utils/filters.ts) stores
// a view's filters as a FilterSet and applies them client-side to every layout; the
// server never inspected the shape. Public sharing needs it on the server: a shared
// view must return only the issues its filters match, not the whole project. So does
// applying a saved action, whose condition is a FilterSet too. Keep the matching
// semantics in sync with the web util.

type FilterField =
  | 'status'
  | 'statusType'
  | 'assignee'
  | 'delegate'
  | 'creator'
  | 'source'
  | 'priority'
  | 'type'
  | 'initiative'
  | 'initiativeLabels'
  | 'cycle'
  | 'labels'
  | 'dueDate'
  | 'startDate'
  | 'created'
  | 'updated';

const ROLLING_DUE_OPERATORS = ['overdue', 'today', 'next_3_days', 'next_7_days'] as const;

type FilterOperator =
  | 'is'
  | 'is_not'
  | 'before'
  | 'after'
  | 'is_set'
  | 'is_not_set'
  | 'contains'
  | 'not_contains'
  | (typeof ROLLING_DUE_OPERATORS)[number];

type FilterValue = string | number | boolean | null;

interface FilterCondition {
  field: string;
  op: FilterOperator;
  values: FilterValue[];
}

interface FilterSet {
  conditions: FilterCondition[];
  // 'any': an issue shows when it meets at least one condition; left out, all of them.
  match?: 'any';
}

const DATE_FIELDS: FilterField[] = ['dueDate', 'startDate', 'created', 'updated'];

// A condition on the initiative or the cycle names either one of them by id or a
// whole status this way ("the running cycle"), so an issue matches both its own id
// and the status it is planned under.
function statusValue(status: string): string {
  return `status:${status}`;
}

function parseCustomFieldKey(field: string): number | null {
  return field.startsWith('cf:') ? Number(field.slice(3)) : null;
}

function isRollingDueOperator(op: FilterOperator): boolean {
  return ROLLING_DUE_OPERATORS.some((candidate) => candidate === op);
}

function isEffectiveCondition(cond: FilterCondition): boolean {
  if (cond.op === 'is_set' || cond.op === 'is_not_set' || isRollingDueOperator(cond.op))
    return true;
  return Array.isArray(cond.values) && cond.values.length > 0;
}

function toFilterSet(raw: unknown): FilterSet {
  if (!raw || typeof raw !== 'object') return { conditions: [] };
  const conditions = (raw as { conditions?: unknown }).conditions;
  if (!Array.isArray(conditions)) return { conditions: [] };
  const valid = conditions.filter(
    (c): c is FilterCondition =>
      !!c && typeof c === 'object' && typeof (c as FilterCondition).field === 'string',
  );
  return { conditions: valid, match: (raw as FilterSet).match === 'any' ? 'any' : undefined };
}

// A moment is taken by the day it falls on in the zone. Like the web util, a value that is
// not a moment is compared as written.
function toDay(value: string | null, timezone: string): string | null {
  if (!value || value.length <= 10) return value;
  const moment = new Date(value);
  return Number.isNaN(moment.getTime()) ? value : dayIn(timezone, moment);
}

function builtinSetValues(
  issue: IssueRow,
  field: FilterField,
  columnStateType: Map<number, string>,
): FilterValue[] {
  switch (field) {
    case 'status':
      return [issue.columnId];
    case 'statusType':
      return [columnStateType.get(issue.columnId) ?? null];
    case 'assignee':
      return [issue.assigneeUserId];
    case 'delegate':
      return [issue.delegateUserId];
    case 'creator':
      return [issue.createdByUserId];
    case 'source':
      return [issue.source];
    case 'priority':
      return [issue.priority];
    case 'type':
      return [issue.typeId];
    case 'initiative':
      return issue.initiative
        ? [issue.initiative.id, statusValue(issue.initiative.status)]
        : [null];
    case 'cycle':
      return issue.cycle ? [issue.cycle.id, statusValue(issue.cycle.status)] : [null];
    case 'initiativeLabels':
      return issue.initiativeLabelIds ?? [null];
    case 'labels':
      return issue.labelIds.length ? issue.labelIds : [null];
    default:
      return [];
  }
}

function builtinDate(issue: IssueRow, field: FilterField): string | null {
  switch (field) {
    case 'dueDate':
      return issue.dueDate;
    case 'startDate':
      return issue.startDate;
    case 'created':
      return issue.createdAt;
    case 'updated':
      return issue.updatedAt;
    default:
      return null;
  }
}

function customFieldValues(issue: IssueRow, fieldId: number): FilterValue[] {
  const entry = issue.fieldValues.find((v) => v.fieldId === fieldId);
  if (!entry) return [null];
  if (entry.optionIds.length) return entry.optionIds;
  if (entry.userIds?.length) return entry.userIds;
  return [entry.value];
}

function customFieldScalar(issue: IssueRow, fieldId: number): FilterValue {
  const entry = issue.fieldValues.find((v) => v.fieldId === fieldId);
  return entry ? entry.value : null;
}

function hasValue(values: FilterValue[]): boolean {
  return values.some((v) => v !== null && v !== '');
}

function matchCondition(
  issue: IssueRow,
  cond: FilterCondition,
  columnStateType: Map<number, string>,
  today: number,
  timezone: string,
): boolean {
  const cfId = parseCustomFieldKey(cond.field);
  const isDate = cfId == null && DATE_FIELDS.includes(cond.field as FilterField);

  if (isRollingDueOperator(cond.op)) {
    if (cond.field !== 'dueDate' || !issue.dueDate) return false;
    const days = (Date.parse(issue.dueDate) - today) / 86_400_000;
    if (cond.op === 'overdue') {
      const stateType = columnStateType.get(issue.columnId);
      return days < 0 && stateType !== 'completed' && stateType !== 'canceled';
    }
    if (cond.op === 'today') return days === 0;
    return days > 0 && days <= (cond.op === 'next_3_days' ? 3 : 7);
  }

  if (cond.op === 'before' || cond.op === 'after') {
    const raw =
      cfId != null
        ? (customFieldScalar(issue, cfId) as string | null)
        : builtinDate(issue, cond.field as FilterField);
    const day = toDay(typeof raw === 'string' ? raw : null, timezone);
    const target = typeof cond.values[0] === 'string' ? cond.values[0] : null;
    if (!day || !target) return false;
    return cond.op === 'before' ? day < target : day > target;
  }

  if (cond.op === 'is_set' || cond.op === 'is_not_set') {
    let present: boolean;
    if (cfId != null) present = hasValue(customFieldValues(issue, cfId));
    else if (isDate) present = builtinDate(issue, cond.field as FilterField) != null;
    else present = hasValue(builtinSetValues(issue, cond.field as FilterField, columnStateType));
    return cond.op === 'is_set' ? present : !present;
  }

  if (cond.op === 'contains' || cond.op === 'not_contains') {
    const raw = cfId != null ? customFieldScalar(issue, cfId) : null;
    const text = typeof raw === 'string' ? raw.toLowerCase() : '';
    const needle = typeof cond.values[0] === 'string' ? cond.values[0].toLowerCase() : '';
    const has = needle !== '' && text.includes(needle);
    return cond.op === 'contains' ? has : !has;
  }

  const issueValues =
    cfId != null
      ? customFieldValues(issue, cfId)
      : builtinSetValues(issue, cond.field as FilterField, columnStateType);
  const overlaps = cond.values.some((cv) => issueValues.includes(cv));
  return cond.op === 'is' ? overlaps : !overlaps;
}

// Public boards, issue links and calendar feeds have no reader and share one UTC day. A signed-in
// caller passes the zone of their preferences, the one the web app filters in for them.
export function applyFilters(
  issues: IssueRow[],
  rawFilters: unknown,
  columns: ColumnRow[],
  timezone = 'UTC',
): IssueRow[] {
  const filters = toFilterSet(rawFilters);
  const active = filters.conditions.filter(isEffectiveCondition);
  if (active.length === 0) return issues;
  const today = Date.parse(todayIn(timezone));
  const columnStateType = new Map(columns.map((c) => [c.id, c.stateType]));
  return issues.filter((issue) => {
    const matches = (cond: FilterCondition) =>
      matchCondition(issue, cond, columnStateType, today, timezone);
    return filters.match === 'any' ? active.some(matches) : active.every(matches);
  });
}
