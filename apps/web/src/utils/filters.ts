// Client-side filter model and matching engine for the project views. A view's
// filters are stored in the DB (kanban_views.filters) as a FilterSet; the same
// set is applied to every layout (Project, Table, Timeline, Calendar) before the
// issues are handed to the view. Keep matching in sync with the API for public views.

import type { StateType } from '@/lib/api/endpoints/columns';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { Issue } from '@/lib/api/endpoints/issues';
import { dayKey, displayDay } from '@/utils/dates';
import {
  BUILTIN_FILTER_FIELDS,
  OPERATORS_BY_KIND,
  type ROLLING_DUE_OPERATORS,
  isRollingDueOperator,
  needsFilterValue,
} from '@/utils/filterFields';
import { uuid } from '@/utils/uuid';
import { isCustomFieldKey } from '@/utils/viewSettings';
import { sameName, type SameName } from '@/utils/mergedProjects';

// The built-in fields a condition can target. Custom fields are targeted with
// the string `cf:<fieldId>` (see customFieldKey / parseCustomFieldKey).
export type BuiltinFilterField =
  | 'status' // the issue's column id
  | 'statusType' // the column's state type (backlog/unstarted/…)
  | 'assignee' // assignee id, or null for "no assignee"
  | 'delegate' // delegate agent id, or null for "no delegate"
  | 'creator' // creator user id, or null for "no creator"
  | 'source' // where the issue came from, such as 'github', or null for one made here
  | 'priority' // priority string, or null for "no priority"
  | 'type' // issue type id, or null for "no type"
  | 'initiative' // initiative id or `status:<status>`, or null for "no initiative"
  | 'initiativeLabels'
  | 'cycle' // cycle id or `status:<status>`, or null for "no cycle"
  | 'labels' // label ids (a issue has any/none of the chosen ones)
  | 'project' // project id, on a board
  | 'dueDate'
  | 'startDate'
  | 'created'
  | 'updated';

// Operators, grouped by the field kinds they apply to:
// - is / is_not: set membership (a value in / not in the chosen set)
// - before / after: date comparison (single date value)
// - is_set / is_not_set: presence (no value needed)
// - contains / not_contains: substring match on text (single string value)
export type FilterOperator =
  | 'is'
  | 'is_not'
  | 'before'
  | 'after'
  | 'is_set'
  | 'is_not_set'
  | 'contains'
  | 'not_contains'
  | (typeof ROLLING_DUE_OPERATORS)[number];

export type FilterValue = string | number | boolean | null;

export interface FilterCondition {
  // Client-only stable key for React lists; not persisted meaningfully.
  id: string;
  // A BuiltinFilterField or `cf:<fieldId>`.
  field: string;
  op: FilterOperator;
  // The chosen values (OR-ed within the condition). Empty for presence and rolling dates.
  values: FilterValue[];
  // The names of the chosen columns, types or labels by id, in a set stored over several
  // projects (see utils/sameNameFilters).
  names?: Record<number, string>;
}

export interface FilterSet {
  conditions: FilterCondition[];
  // 'any': an issue shows when it meets at least one condition. Left out, it must
  // meet all of them, which is what every set saved before this key means.
  match?: 'any';
  // In memory only, never stored: a set this one is AND-ed with, for a saved view's
  // conditions under ad-hoc ones when either matches any (see mergeFilters).
  and?: FilterSet;
}

export const EMPTY_FILTER_SET: FilterSet = { conditions: [] };

// The value that stands for a whole status of the initiative or the cycle an issue
// is planned under, instead of one of them by id: "the running cycle", "the active
// initiatives". A saved view built on it follows the cycles as they roll over. An
// issue matches both its own id and the status it is in.
export function statusValue(status: string): string {
  return `status:${status}`;
}

export function parseStatusValue(value: FilterValue): string | null {
  return typeof value === 'string' && value.startsWith('status:') ? value.slice(7) : null;
}

export function parseCustomFieldKey(field: string): number | null {
  return field.startsWith('cf:') ? Number(field.slice(3)) : null;
}

// Whether a set ORs its conditions. One left with a single effective condition matches
// the same issues as one that matches all, and is read as all everywhere.
export function isAnyMatch(filters: FilterSet | null | undefined): boolean {
  return filters?.match === 'any' && filters.conditions.filter(isEffectiveCondition).length > 1;
}

// The set without its "any" once fewer than two conditions are left: the match select
// is gone then, and the next condition added should narrow the result, not widen it.
export function withLoneMatchCleared(set: FilterSet): FilterSet {
  if (set.match !== 'any' || set.conditions.length > 1) return set;
  const { match: _match, ...all } = set;
  return all;
}

// A FilterSet is only "active" (narrows the project) when it has at least one
// condition. A condition with an empty value set for a value-based operator is
// ignored, so a half-built condition in the UI does not hide everything.
export function isActiveFilterSet(filters: FilterSet | null | undefined): boolean {
  return (
    !!filters && (filters.conditions.some(isEffectiveCondition) || isActiveFilterSet(filters.and))
  );
}

// The conditions every issue the set lets through meets: all of a set that matches
// all, none of one that matches any, plus those of the set it is AND-ed with.
export function requiredConditions(filters: FilterSet): FilterCondition[] {
  const own = isAnyMatch(filters) ? [] : filters.conditions;
  return filters.and ? [...own, ...requiredConditions(filters.and)] : own;
}

export function hasRollingDueFilter(set: FilterSet | null | undefined): boolean {
  return (
    !!set &&
    (set.conditions.some((c) => isRollingDueOperator(c.op)) || hasRollingDueFilter(set.and))
  );
}

// Saved conditions can lack a values array. Only operators that take a value need it.
export function isEffectiveCondition(cond: FilterCondition): boolean {
  if (!needsFilterValue(cond.op)) return true;
  return Array.isArray(cond.values) && cond.values.length > 0;
}

const BUILTIN_FIELDS = new Set<unknown>(BUILTIN_FILTER_FIELDS);
const OPERATORS = new Set<unknown>(Object.values(OPERATORS_BY_KIND).flat());

function isFilterValue(value: unknown): value is FilterValue {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

function isFilterCondition(value: unknown): value is FilterCondition {
  const c = value as Partial<Record<keyof FilterCondition, unknown>> | null;
  return (
    typeof c?.id === 'string' &&
    typeof c.field === 'string' &&
    (BUILTIN_FIELDS.has(c.field) || isCustomFieldKey(c.field)) &&
    OPERATORS.has(c.op) &&
    (!isRollingDueOperator(c.op) || c.field === 'dueDate') &&
    Array.isArray(c.values) &&
    c.values.every(isFilterValue)
  );
}

// A filter set read back from browser storage, which an older version or a hand edit
// may have left in any shape. A condition the filter bar or the matching could not
// read is dropped; anything that is not a set reads as no filter.
export function toFilterSet(raw: unknown): FilterSet {
  const set = raw as { conditions?: unknown; match?: unknown } | null | undefined;
  if (!Array.isArray(set?.conditions)) return EMPTY_FILTER_SET;
  const conditions = set.conditions.filter(isFilterCondition);
  if (set.match === 'any' && conditions.length > 1) return { conditions, match: 'any' };
  return { conditions };
}

// The set without its conditions on a custom field missing from `fields`. A stored
// condition outlives a field deleted since: it would match no issue, and the filter
// bar has no pill to remove it from. The same set comes back when nothing is dropped.
export function withExistingFields(set: FilterSet, fields: readonly { id: number }[]): FilterSet {
  const ids = new Set(fields.map((f) => f.id));
  const kept = set.conditions.filter((c) => {
    const id = parseCustomFieldKey(c.field);
    return id == null || ids.has(id);
  });
  return kept.length === set.conditions.length
    ? set
    : withLoneMatchCleared({ ...set, conditions: kept });
}

// Normalizes any date the store returns to a "YYYY-MM-DD" day for comparison:
// due/start dates are already that; a moment (created/updated, a datetime custom
// field) is taken by the day it falls on in the user's zone, which is the day the
// views render it as. String comparison on this format orders correctly.
function toDay(value: string | null): string | null {
  if (!value) return null;
  return value.length <= 10 ? value : dayKey(value);
}

// What matching reads from the project: the state type of each column and, on a board,
// the column, type or label that stands for each one of its name.
interface Lookup {
  stateType: Map<number, StateType>;
  same: SameName | null;
  today?: number;
}

function lookupOf(project: ProjectDetail, filters?: FilterSet | null, today?: string): Lookup {
  return {
    stateType: new Map(project.columns.map((c) => [c.id, c.stateType])),
    same: sameName(project),
    today: hasRollingDueFilter(filters) ? Date.parse(today ?? displayDay()) : undefined,
  };
}

const firstOf = (same: Map<number, number> | undefined, id: number) => same?.get(id) ?? id;

// The values a condition picks, read like the issue's: on a board a stored column, type or
// label stands for every one of its name.
function wantedValues(cond: FilterCondition, lookup: Lookup): FilterValue[] {
  let same: Map<number, number> | undefined;
  if (cond.field === 'status') same = lookup.same?.columns;
  else if (cond.field === 'type') same = lookup.same?.types;
  else if (cond.field === 'labels' || cond.field === 'initiativeLabels') same = lookup.same?.labels;
  if (!same) return cond.values;
  return cond.values.map((value) => (typeof value === 'number' ? firstOf(same, value) : value));
}

// The issue's value(s) for a built-in set-membership field, as an array so
// multi-valued fields (labels) and single-valued ones share one code path. A
// missing value is represented as [null] so an "is No assignee" condition can
// match it.
function builtinSetValues(issue: Issue, field: BuiltinFilterField, lookup: Lookup): FilterValue[] {
  switch (field) {
    case 'status':
      return [firstOf(lookup.same?.columns, issue.columnId)];
    case 'statusType':
      return [lookup.stateType.get(issue.columnId) ?? null];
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
      return [issue.typeId == null ? null : firstOf(lookup.same?.types, issue.typeId)];
    case 'initiative':
      return issue.initiative
        ? [issue.initiative.id, statusValue(issue.initiative.status)]
        : [null];
    case 'cycle':
      return issue.cycle ? [issue.cycle.id, statusValue(issue.cycle.status)] : [null];
    case 'initiativeLabels':
    case 'labels': {
      const ids = field === 'labels' ? issue.labelIds : issue.initiativeLabelIds;
      return ids?.length ? ids.map((id) => firstOf(lookup.same?.labels, id)) : [null];
    }
    case 'project':
      return [issue.projectId];
    default:
      return [];
  }
}

// The issue's raw date string for a built-in date field (or null if unset).
function builtinDate(issue: Issue, field: BuiltinFilterField): string | null {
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

const DATE_FIELDS: BuiltinFilterField[] = ['dueDate', 'startDate', 'created', 'updated'];

// A custom field's stored value(s) on a issue: its selected option ids if any,
// otherwise its scalar value. [null] when nothing is set, so presence and
// "No value" style conditions work.
function customFieldValues(issue: Issue, fieldId: number): FilterValue[] {
  const entry = issue.fieldValues?.find((v) => v.fieldId === fieldId);
  if (!entry) return [null];
  if (entry.optionIds.length) return entry.optionIds;
  if (entry.userIds?.length) return entry.userIds;
  return [entry.value];
}

function customFieldScalar(issue: Issue, fieldId: number): FilterValue {
  const entry = issue.fieldValues?.find((v) => v.fieldId === fieldId);
  return entry ? entry.value : null;
}

// Whether a set of values counts as present for is_set/is_not_set: a null or an
// empty string is what an unset field reads as.
export function hasValue(values: FilterValue[]): boolean {
  return values.some((v) => v !== null && v !== '');
}

// Whether one issue satisfies one condition.
function matchCondition(issue: Issue, cond: FilterCondition, lookup: Lookup): boolean {
  const cfId = parseCustomFieldKey(cond.field);
  const isDate = cfId == null && DATE_FIELDS.includes(cond.field as BuiltinFilterField);

  if (isRollingDueOperator(cond.op)) {
    if (cond.field !== 'dueDate' || !issue.dueDate || lookup.today == null) return false;
    // Both date-only keys parse at UTC midnight, even across a local clock change.
    const days = (Date.parse(issue.dueDate) - lookup.today) / 86_400_000;
    if (cond.op === 'overdue') {
      const stateType = lookup.stateType.get(issue.columnId);
      return days < 0 && stateType !== 'completed' && stateType !== 'canceled';
    }
    if (cond.op === 'today') return days === 0;
    return days > 0 && days <= (cond.op === 'next_3_days' ? 3 : 7);
  }

  // Date operators (built-in date fields; custom date fields also route here
  // when the UI picks before/after/is_set on them).
  if (cond.op === 'before' || cond.op === 'after') {
    const raw =
      cfId != null
        ? (customFieldScalar(issue, cfId) as string | null)
        : builtinDate(issue, cond.field as BuiltinFilterField);
    const day = toDay(typeof raw === 'string' ? raw : null);
    const target = typeof cond.values[0] === 'string' ? (cond.values[0] as string) : null;
    if (!day || !target) return false;
    return cond.op === 'before' ? day < target : day > target;
  }

  if (cond.op === 'is_set' || cond.op === 'is_not_set') {
    let present: boolean;
    if (cfId != null) present = hasValue(customFieldValues(issue, cfId));
    else if (isDate) present = builtinDate(issue, cond.field as BuiltinFilterField) != null;
    else present = hasValue(builtinSetValues(issue, cond.field as BuiltinFilterField, lookup));
    return cond.op === 'is_set' ? present : !present;
  }

  if (cond.op === 'contains' || cond.op === 'not_contains') {
    const raw = cfId != null ? customFieldScalar(issue, cfId) : null;
    const text = typeof raw === 'string' ? raw.toLowerCase() : '';
    const needle =
      typeof cond.values[0] === 'string' ? (cond.values[0] as string).toLowerCase() : '';
    const has = needle !== '' && text.includes(needle);
    return cond.op === 'contains' ? has : !has;
  }

  // is / is_not — set membership.
  const issueValues =
    cfId != null
      ? customFieldValues(issue, cfId)
      : builtinSetValues(issue, cond.field as BuiltinFilterField, lookup);
  const overlaps = wantedValues(cond, lookup).some((cv) => issueValues.includes(cv));
  return cond.op === 'is' ? overlaps : !overlaps;
}

// Whether an issue meets the set: every effective condition, or at least one when the
// set matches any, and the set it is AND-ed with.
function matchesSet(issue: Issue, set: FilterSet, lookup: Lookup): boolean {
  const active = set.conditions.filter(isEffectiveCondition);
  const matches = (cond: FilterCondition) => matchCondition(issue, cond, lookup);
  const own =
    active.length === 0 || (isAnyMatch(set) ? active.some(matches) : active.every(matches));
  return own && (!set.and || matchesSet(issue, set.and, lookup));
}

// Returns the issues that satisfy the set (see matchesSet). An empty or all-empty
// set returns the input unchanged. Generic over the issue shape so a board issue
// keeps its relations through the filter.
export function applyFilters<T extends Issue>(
  issues: T[],
  filters: FilterSet | null | undefined,
  project: ProjectDetail,
  today?: string,
): T[] {
  if (!isActiveFilterSet(filters)) return issues;
  const lookup = lookupOf(project, filters, today);
  return issues.filter((t) => matchesSet(t, filters!, lookup));
}

// How many of the issues hold each value of a set or boolean field, counted the way
// a condition matches them: an issue in the active cycle counts for that cycle and
// for "Active cycle", and an issue with no assignee counts for null.
export function countIssuesByValue(
  issues: Issue[],
  field: string,
  project: ProjectDetail,
): Map<FilterValue, number> {
  const lookup = lookupOf(project);
  const cfId = parseCustomFieldKey(field);
  const counts = new Map<FilterValue, number>();
  for (const issue of issues) {
    const values =
      cfId != null
        ? customFieldValues(issue, cfId)
        : builtinSetValues(issue, field as BuiltinFilterField, lookup);
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

// The field's first "is" condition, which a value picked for the field joins.
export function fieldCondition(filters: FilterSet, field: string): FilterCondition | undefined {
  return filters.conditions.find((c) => c.field === field && c.op === 'is');
}

// The set with "field is value": the value joins the field's first "is" condition,
// or a new condition holds it. Also returns that condition's id.
export function withFieldValue(
  filters: FilterSet,
  field: string,
  value: FilterValue,
): { filters: FilterSet; id: string } {
  const existing = fieldCondition(filters, field);
  if (!existing) {
    const added: FilterCondition = { id: uuid(), field, op: 'is', values: [value] };
    return { filters: { ...filters, conditions: [...filters.conditions, added] }, id: added.id };
  }
  const values = existing.values.includes(value) ? existing.values : [...existing.values, value];
  return {
    filters: {
      ...filters,
      conditions: filters.conditions.map((c) => (c.id === existing.id ? { ...c, values } : c)),
    },
    id: existing.id,
  };
}

// The set with `value` added to the condition `id`, or taken out of it. A condition
// left with no value is dropped, so no empty condition stays behind.
export function toggleConditionValue(
  filters: FilterSet,
  id: string,
  value: FilterValue,
): FilterSet {
  const conditions: FilterCondition[] = [];
  for (const c of filters.conditions) {
    if (c.id !== id) {
      conditions.push(c);
      continue;
    }
    const values = c.values.includes(value)
      ? c.values.filter((v) => v !== value)
      : [...c.values, value];
    if (values.length > 0) conditions.push({ ...c, values });
  }
  return withLoneMatchCleared({ ...filters, conditions });
}

// Whether one issue satisfies the set (see matchesSet). An empty or all-empty set
// matches every issue (used for a manual action that is always available).
// Half-built conditions (a value-based operator with no values) are ignored,
// matching applyFilters.
export function matchesFilterSet(
  issue: Issue,
  filters: FilterSet | null | undefined,
  project: ProjectDetail,
): boolean {
  if (!isActiveFilterSet(filters)) return true;
  return matchesSet(issue, filters!, lookupOf(project, filters));
}
