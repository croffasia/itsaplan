// Grouping, sorting and drop-position helpers shared by the project views (Project,
// Table, Timeline, Calendar) so they bucket and order issues the same way. Date
// and avatar helpers live in lib/dates and lib/avatar.

import type { Column, StateType } from '@/lib/api/endpoints/columns';
import type { CustomField } from '@/lib/api/endpoints/customFields';
import type { IssueType } from '@/lib/api/endpoints/issueTypes';
import type { Label } from '@/lib/api/endpoints/labels';
import type { Assignee, Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { InitiativeRef, Issue, IssuePatch, NewIssueInput } from '@/lib/api/endpoints/issues';
import type { CycleOption } from '@/lib/api/endpoints/cycles';
import type { InitiativeOption } from '@/lib/api/endpoints/initiatives';
import { displayDay } from '@/utils/dates';
import { CYCLE_STATUS_META } from '@/utils/cycleMeta';
import { PRIORITY_ORDER, PRIORITY_RANK, STATE_TYPES } from '@/utils/fieldOptions';
import {
  hasValue,
  isEffectiveCondition,
  parseStatusValue,
  requiredConditions,
  statusValue,
  type FilterCondition,
  type FilterSet,
  type FilterValue,
} from '@/utils/filters';
import { compareByGroupOrder } from '@/utils/initiativeMeta';
import { firstsOfName, projectLabel, sameName } from '@/utils/mergedProjects';
import {
  customFieldId,
  isCustomFieldKey,
  type CustomFieldKey,
  type GroupField,
  type ViewSettings,
} from '@/utils/viewSettings';
import {
  groupMemberField,
  holdsMembers,
  memberCandidates,
  memberFieldValue,
  memberGroupKey,
} from '@/utils/memberFields';
import type { Sort } from '@/utils/viewTypes';

export type { Sort, SortField } from '@/utils/viewTypes';

// What a call site fills a new issue with. newIssueInput fills in the rest.
export type NewIssueDefaults = Partial<
  Pick<
    NewIssueInput,
    | 'columnId'
    | 'typeId'
    | 'initiativeId'
    | 'cycleId'
    | 'assigneeUserId'
    | 'delegateUserId'
    | 'priority'
    | 'title'
    | 'description'
    | 'parentId'
    | 'labelIds'
    | 'startDate'
    | 'dueDate'
  >
> & {
  // Member custom fields the dialog opens with, set once the issue exists (they
  // are not part of the create payload).
  fieldValues?: { fieldId: number; userId: string }[];
  // On a board: the project the issue is created in.
  projectId?: number;
  // From a state type group: the issue starts in the project's first column of that type.
  stateType?: StateType;
  // Resolve on creation because the board can stay open across midnight.
  dueToday?: boolean;
};

// The project members a picker offers as an issue assignee: real people whose
// accounts are active. Deactivated accounts stay in project.assignees so existing
// assignments, filters, member fields and mentions keep resolving.
export function assignableMembers(assignees: Assignee[]): Assignee[] {
  return assignees.filter((a) => a.kind === 'member' && a.canAssign);
}

// A new issue from its defaults. What they leave out gets the first column, or the first
// of the state type they name, the default type, and the creating user as the assignee
// when they are a member. A default cycle that is not among the planned ones has finished,
// and nothing new is planned into it; a default assignee whose account is deactivated is
// dropped the same way.
export function newIssueInput(
  project: ProjectDetail,
  defaults: NewIssueDefaults,
  userId: string | null,
): NewIssueInput {
  // null is an explicit "No assignee", from the board group of that name.
  const candidateAssignee =
    defaults.assigneeUserId === undefined ? userId : defaults.assigneeUserId;
  const assigneeUserId =
    candidateAssignee != null &&
    assignableMembers(project.assignees).some((a) => a.userId === candidateAssignee)
      ? candidateAssignee
      : null;
  let dueDate = defaults.dueDate;
  if (dueDate === undefined && defaults.dueToday) {
    const today = displayDay();
    if (!defaults.startDate || defaults.startDate <= today) dueDate = today;
  }
  const ofType = defaults.stateType
    ? project.columns.find((c) => c.stateType === defaults.stateType)
    : undefined;
  return {
    title: defaults.title ?? '',
    description: defaults.description,
    columnId: defaults.columnId ?? (ofType ?? project.columns[0])?.id ?? 0,
    typeId:
      defaults.typeId === undefined
        ? (project.issueTypes.find((t) => t.isDefault)?.id ?? null)
        : defaults.typeId,
    initiativeId: defaults.initiativeId ?? null,
    cycleId: project.plannedCycles.find((c) => c.id === defaults.cycleId)?.id ?? null,
    assigneeUserId,
    delegateUserId: defaults.delegateUserId ?? null,
    priority: defaults.priority ?? null,
    parentId: defaults.parentId ?? null,
    startDate: defaults.startDate ?? null,
    dueDate: dueDate ?? null,
    labelIds: defaults.labelIds ?? [],
  };
}

// The value a condition every issue meets pins its field to. A field named by several conditions,
// or by one that allows several values, is not pinned to any.
function pinnedFilterValues(conditions: FilterCondition[]): Map<string, FilterValue | undefined> {
  const pinned = new Map<string, FilterValue | undefined>();
  for (const cond of conditions) {
    if (cond.op !== 'is') continue;
    const pins = cond.values.length === 1 && !pinned.has(cond.field);
    pinned.set(cond.field, pins ? cond.values[0] : undefined);
  }
  return pinned;
}

// The one entity of a status, for a condition that pins a whole status ("the
// active cycle") instead of naming one. Several of them name nothing.
function onlyWithStatus(entities: { id: number; status: string }[], status: string) {
  const inStatus = entities.filter((e) => e.status === status);
  return inStatus.length === 1 ? inStatus[0].id : undefined;
}

// The defaults a new issue takes from the active filters, so an issue created on
// a filtered board stays visible on it. They fill in only what the call site left
// out — what the user pointed at wins over the filters.
export function defaultsFromFilters(
  filters: FilterSet,
  planned: { cycles: CycleOption[]; initiatives: InitiativeOption[] },
): NewIssueDefaults {
  const conditions = requiredConditions(filters);
  const pinned = pinnedFilterValues(conditions);
  const pinnedId = (field: string) => {
    const value = pinned.get(field);
    return typeof value === 'number' || value === null ? value : undefined;
  };
  const pinnedText = (field: string) => {
    const value = pinned.get(field);
    return typeof value === 'string' || value === null ? value : undefined;
  };

  const pinnedEntity = (field: string, entities: { id: number; status: string }[]) => {
    const value = pinned.get(field);
    if (typeof value === 'number' || value === null) return value;
    const status = parseStatusValue(value ?? null);
    return status === null ? undefined : onlyWithStatus(entities, status);
  };

  const labelId = pinnedId('labels');
  const defaults: NewIssueDefaults = {
    // A column is never pinned to null: every issue has one.
    columnId: pinnedId('status') ?? undefined,
    typeId: pinnedId('type'),
    initiativeId: pinnedEntity('initiative', planned.initiatives),
    cycleId: pinnedEntity('cycle', planned.cycles),
    assigneeUserId: pinnedText('assignee'),
    delegateUserId: pinnedText('delegate'),
    priority: pinnedText('priority'),
    labelIds: labelId != null ? [labelId] : undefined,
    projectId: pinnedId('project') ?? undefined,
    dueToday: conditions.some((c) => c.field === 'dueDate' && c.op === 'today') || undefined,
  };
  // The dialog reads an explicit undefined as "no assignee" / "no type".
  return Object.fromEntries(Object.entries(defaults).filter(([, v]) => v !== undefined));
}

// Fallback dot/bar color for a group or issue whose status/type has no color.
export const DEFAULT_COLOR = '#6b7280';

// Every display mode (Project, Table, Timeline, Calendar) takes the same props, so
// App can render whichever one is selected without special-casing. `settings`
// are the active project+view's display settings (see lib/viewSettings).
export interface WorkItemsViewProps {
  project: ProjectDetail;
  // The conditions the project's issues were filtered by. The layouts re-read them
  // to leave out the groups those conditions exclude (see buildGroups).
  filters: FilterSet;
  // Issues per column id before those filters are applied. A column's WIP limit is
  // measured against this rather than the cards on screen, so the limit means the
  // same thing to every viewer whatever they have filtered.
  columnCounts: Map<number, number>;
  // Custom field definitions applicable to this project (global + the project's
  // type-scoped fields). The Table and the Timeline render enabled ones as columns.
  customFields: CustomField[];
  settings: ViewSettings;
  // Persist a settings change (used by the flat project to store hidden columns in
  // the view's display). Routes through the view editor: on a saved view it
  // starts an edit (saved on Save), on the All tab it writes localStorage.
  onSettingsChange: (settings: ViewSettings) => void;
  onOpenIssue: (id: number) => void;
  onAddIssue: (defaults: NewIssueDefaults) => void;
  // What this board puts on a new issue: its filters, and the cycle or initiative
  // it shows. onAddIssue applies them already; a layout that creates an issue
  // itself applies them too.
  newIssueDefaults: NewIssueDefaults;
  // When true the view is a public read-only share: dragging, adding issues and
  // multi-select are disabled, but opening an issue (onOpenIssue) still works.
  // Defaults to false (the normal authenticated board).
  readOnly?: boolean;
  // The board shows one cycle's or initiative's issues. A column's cards are then only
  // part of what its WIP limit counts, so its header counts the cards and shows no
  // limit; a drop is still checked against it.
  scoped?: boolean;
}

// Lookup maps over a project's reference data, shared by every column/row/cell so each
// render is a map get instead of an array find. A layout reads them with useMaps.
export interface Maps {
  typeById: Map<number, IssueType>;
  memberFieldById: Map<number, CustomField>;
  labelById: Map<number, Label>;
  assigneeById: Map<string, Assignee>;
  columnById: Map<number, Column>;
  // The projects of a board, for the Project property. Empty on one project.
  projectById: Map<number, Project>;
}

export function buildMaps(
  project: Pick<
    ProjectDetail,
    'issueTypes' | 'labels' | 'assignees' | 'columns' | 'customFields' | 'merged'
  >,
): Maps {
  return {
    memberFieldById: new Map(project.customFields.filter(holdsMembers).map((f) => [f.id, f])),
    typeById: new Map(project.issueTypes.map((t) => [t.id, t])),
    labelById: new Map(project.labels.map((l) => [l.id, l])),
    assigneeById: new Map(project.assignees.map((a) => [a.userId, a])),
    columnById: new Map(project.columns.map((c) => [c.id, c])),
    projectById: new Map((project.merged?.projects ?? []).map((p) => [p.project.id, p.project])),
  };
}

// The status color of a issue (its column's color), or the neutral default.
export function issueColor(issue: Issue, maps: Maps): string {
  return maps.columnById.get(issue.columnId)?.color ?? DEFAULT_COLOR;
}

// Returns a new array sorted by the chosen field. Missing values (no assignee,
// no due date, …) always sort last, regardless of direction, matching Linear.
// Ties fall back to the manual position so the order is stable. 'manual' returns
// the input unchanged (already position-ordered by the API).
export function sortIssues<T extends Issue>(
  issues: T[],
  sort: Sort,
  project: ProjectDetail,
  statusOrder?: readonly number[],
): T[] {
  if (sort.field === 'manual') return issues;

  const columnIndex = new Map<number, number>();
  statusColumns(project, statusOrder).forEach(([, ids], index) => {
    for (const id of ids) columnIndex.set(id, index);
  });
  const assigneeName = new Map(project.assignees.map((a) => [a.userId, a.name]));
  const typeName = new Map(project.issueTypes.map((t) => [t.id, t.name]));
  const dir = sort.dir === 'desc' ? -1 : 1;

  const numericField =
    sort.field === 'identifier' || sort.field === 'status' || sort.field === 'priority';

  const numKey = (t: Issue): number => {
    switch (sort.field) {
      case 'identifier':
        return Number(t.identifier.split('-').pop()) || 0;
      case 'status':
        return columnIndex.get(t.columnId) ?? Number.POSITIVE_INFINITY;
      case 'priority':
        return PRIORITY_RANK[t.priority ?? ''] ?? 4;
      default:
        return 0;
    }
  };

  const strKey = (t: Issue): string | null => {
    switch (sort.field) {
      case 'title':
        return t.title;
      case 'assignee':
        return t.assigneeUserId != null ? (assigneeName.get(t.assigneeUserId) ?? '') : null;
      case 'type':
        return t.typeId != null ? (typeName.get(t.typeId) ?? '') : null;
      case 'startDate':
        return t.startDate;
      case 'dueDate':
        return t.dueDate;
      case 'created':
        return t.createdAt;
      case 'updated':
        return t.updatedAt;
      default:
        return null;
    }
  };

  return [...issues].sort((a, b) => {
    let cmp: number;
    if (numericField) {
      cmp = numKey(a) - numKey(b);
    } else {
      const sa = strKey(a);
      const sb = strKey(b);
      if (!sa && !sb) cmp = 0;
      else if (!sa)
        return 1; // missing value last, unaffected by direction
      else if (!sb) return -1;
      else cmp = sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
    }
    if (cmp === 0) return a.position - b.position;
    return cmp * dir;
  });
}

// Positions for `count` issues dropped at `index` within `issuesInColumn`, in the
// order they should end up — spread evenly between their new neighbors, so
// inserting never requires renumbering the rest of the column (the same
// fractional-index trick Linear's sortOrder uses).
export function positionsAt(issuesInColumn: Issue[], index: number, count: number): number[] {
  const before = issuesInColumn[index - 1]?.position;
  const at = issuesInColumn[index]?.position;
  // Room to stand in for a missing neighbor, wide enough to keep the steps 1000
  // apart at either end of the column.
  const gap = 1000 * (count + 1);
  const lower = before ?? (at != null ? at - gap : 0);
  const upper = at ?? lower + gap;
  const step = (upper - lower) / (count + 1);
  return Array.from({ length: count }, (_, n) => lower + step * (n + 1));
}

// Groups a project's issues by column id, preserving each column's ordering. The
// map always has an (empty) entry for every column id in `columnIds`.
export function groupByColumn(columnIds: number[], issues: Issue[]): Map<number, Issue[]> {
  const byColumn = new Map<number, Issue[]>();
  for (const id of columnIds) byColumn.set(id, []);
  for (const issue of issues) byColumn.get(issue.columnId)?.push(issue);
  return byColumn;
}

// What a drop into a group writes: the patch of the built-in fields it stands for,
// and the member custom field values, one per grouping level that names such a
// field. A two-level grouping merges both levels (see mergeAssign).
export interface GroupAssign {
  patch: IssuePatch;
  fields: { fieldId: number; userId: string | null }[];
  // On a board: the project the group stands for.
  projectId?: number;
  // A state type group: the column depends on the issue's project (see columnOfStateType).
  stateType?: StateType;
  // The only issues the drop may carry, when one of two levels takes none from elsewhere.
  only?: Issue[];
}

// The column a drop into a state type group gives an issue: the one it is in when that is
// of the type already, else the first of the type among its project's `columns`.
export function columnOfStateType(
  columns: Column[],
  current: number,
  stateType: StateType,
): number | undefined {
  const held = columns.find((c) => c.id === current);
  return held?.stateType === stateType
    ? current
    : columns.find((c) => c.stateType === stateType)?.id;
}

// The assign of a built-in grouping: a patch alone, no custom field to write.
const patchOnly = (patch: IssuePatch): GroupAssign => ({ patch, fields: [] });

// One Project column / Table section when grouping by the chosen field. `key` is a
// stable id (field-prefixed so different groupings never collide). `assign` is
// what reassigns a issue dropped into this group; null marks a group that takes no
// drop (the single 'none' group, a finished cycle, a source).
export interface IssueGroup {
  key: string;
  name: string;
  color?: string;
  stateType?: StateType; // status groups, for the state icon
  assign: GroupAssign | null;
  // What a filter condition on the grouping field matches this group by: the
  // field's value, plus the status an initiative or a cycle is in. Read by
  // buildGroups to drop the groups an active filter makes unreachable, and by
  // groupIssues to place each issue in the group that holds its value.
  values: FilterValue[];
}

// The names a grouping needs beyond the project's own entities: the "No …" group
// of each nullable field, and the priority values. Supplied by useGroupLabels so
// they read in the reader's language.
export interface GroupLabels {
  noAssignee: string;
  noDelegate: string;
  noPriority: string;
  noType: string;
  noInitiative: string;
  noCycle: string;
  noSource: string;
  // The "No value" group of a member custom field, which has no name of its own.
  noMember: string;
  priority: (value: string) => string;
  source: (value: string) => string;
  stateType: (value: StateType) => string;
}

// The groups for a project under the chosen grouping field, in display order.
// Every nullable field gets a "No …" group, the last one, so an unset issue still has
// a home (and a drop target that clears the field). `filters` drops the groups its own
// conditions exclude: a filter on the grouping field makes those unreachable — no
// issue can show there and a drop into one would hide the card it moved.
export function buildGroups(
  project: ProjectDetail,
  group: GroupField,
  labels: GroupLabels,
  filters: FilterSet,
  statusOrder?: readonly number[],
): IssueGroup[] {
  return allowedGroups(allGroups(project, group, labels, statusOrder), group, filters);
}

// Unlisted columns follow in project order; ids not in `columns` are ignored.
export function orderColumns(
  columns: readonly Column[],
  statusOrder?: readonly number[],
): Column[] {
  if (!statusOrder?.length) return [...columns];
  const rank = new Map(statusOrder.map((id, i) => [id, i]));
  const unlisted = statusOrder.length;
  return [...columns].sort((a, b) => (rank.get(a.id) ?? unlisted) - (rank.get(b.id) ?? unlisted));
}

// Moves `activeId` to `overId`'s slot in the full column list so hidden, filtered,
// collapsed and pinned columns keep their place. Returns `[]` when the result
// matches the default project order.
export function reorderStatusColumns(
  columns: readonly Column[],
  statusOrder: readonly number[],
  activeId: number,
  overId: number,
): number[] {
  const ordered = orderColumns(columns, statusOrder);
  const from = ordered.findIndex((c) => c.id === activeId);
  const to = ordered.findIndex((c) => c.id === overId);
  if (from === -1 || to === -1 || from === to) return [...statusOrder];
  const next = [...ordered];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next.every((c, i) => c.id === columns[i].id) ? [] : next.map((c) => c.id);
}

// Status columns merged by name on a board, in the view's custom order when set.
export function statusColumns(
  project: ProjectDetail,
  statusOrder?: readonly number[],
): [Column, number[]][] {
  const groups = sameNameGroups(project.columns, sameName(project)?.columns);
  if (!statusOrder?.length) return groups;
  const byId = new Map(groups.map(([c, ids]) => [c.id, ids]));
  return orderColumns(
    groups.map(([c]) => c),
    statusOrder,
  ).map((c) => [c, byId.get(c.id)!]);
}

// The initiatives the loaded issues are in, by status, by title within one status.
export function issueInitiatives(project: ProjectDetail): InitiativeRef[] {
  const seen = new Map<number, InitiativeRef>();
  for (const issue of project.issues)
    if (issue.initiative) seen.set(issue.initiative.id, issue.initiative);
  return [...seen.values()].sort(compareByGroupOrder);
}

function allGroups(
  project: ProjectDetail,
  group: GroupField,
  labels: GroupLabels,
  statusOrder?: readonly number[],
): IssueGroup[] {
  if (isCustomFieldKey(group)) return memberGroups(project, group, labels);
  switch (group) {
    case 'status':
      return statusColumns(project, statusOrder).map(([c, ids]) => ({
        key: `c${c.id}`,
        name: c.name,
        color: c.color,
        stateType: c.stateType,
        assign: patchOnly({ columnId: c.id }),
        values: ids,
      }));
    case 'statusType':
      return STATE_TYPES.flatMap((type) => {
        const ids = project.columns.filter((c) => c.stateType === type).map((c) => c.id);
        if (ids.length === 0) return [];
        return [
          {
            key: `st-${type}`,
            name: labels.stateType(type),
            stateType: type,
            assign: { patch: {}, fields: [], stateType: type },
            // The type for a State type filter, the columns for the issues in them.
            values: [type, ...ids],
          },
        ];
      });
    case 'project':
      return (project.merged?.projects ?? []).map(({ project: p }) => ({
        key: `pr${p.id}`,
        name: projectLabel(p),
        assign: { patch: {}, fields: [], projectId: p.id },
        values: [p.id],
      }));
    case 'assignee': {
      // Active members get a lane an issue can be dropped into or created in. A
      // deactivated member gets a lane only while an issue on the board still holds
      // them — taking no drop, the way a finished cycle does — so their remaining work
      // stays visible without offering them as a target.
      const held = new Set<string>();
      for (const issue of project.issues) {
        if (issue.assigneeUserId) held.add(issue.assigneeUserId);
      }
      return [
        ...project.assignees
          .filter((a) => a.kind === 'member' && (a.canAssign || held.has(a.userId)))
          .map((a) => ({
            key: `a${a.userId}`,
            name: a.name,
            assign: a.canAssign ? patchOnly({ assigneeUserId: a.userId }) : null,
            values: [a.userId],
          })),
        {
          key: 'a-none',
          name: labels.noAssignee,
          assign: patchOnly({ assigneeUserId: null }),
          values: [null],
        },
      ];
    }
    case 'delegate':
      return [
        ...project.assignees
          .filter((a) => a.kind === 'agent')
          .map((a) => ({
            key: `d${a.userId}`,
            name: a.name,
            assign: patchOnly({ delegateUserId: a.userId }),
            values: [a.userId],
          })),
        {
          key: 'd-none',
          name: labels.noDelegate,
          assign: patchOnly({ delegateUserId: null }),
          values: [null],
        },
      ];
    case 'priority':
      return [
        ...PRIORITY_ORDER.map((value) => ({
          key: `p${value}`,
          name: labels.priority(value),
          assign: patchOnly({ priority: value }),
          values: [value],
        })),
        {
          key: 'p-none',
          name: labels.noPriority,
          assign: patchOnly({ priority: null }),
          values: [null],
        },
      ];
    case 'type':
      return [
        ...sameNameGroups(project.issueTypes, sameName(project)?.types).map(([t, ids]) => ({
          key: `t${t.id}`,
          name: t.name,
          color: t.color,
          assign: patchOnly({ typeId: t.id }),
          values: ids,
        })),
        { key: 't-none', name: labels.noType, assign: patchOnly({ typeId: null }), values: [null] },
      ];
    case 'initiative': {
      // Lanes come from the initiatives the loaded issues are linked to (each issue
      // carries its initiative). Initiatives with no issue on the board get no lane;
      // the full list is fetched on demand only where a picker needs it. The
      // lanes come by status, by title within one status.
      const options = issueInitiatives(project).map((i) => ({
        key: `i${i.id}`,
        name: i.title,
        assign: patchOnly({ initiativeId: i.id }),
        values: [i.id, statusValue(i.status)],
      }));
      return [
        ...options,
        {
          key: 'i-none',
          name: labels.noInitiative,
          assign: patchOnly({ initiativeId: null }),
          values: [null],
        },
      ];
    }
    case 'cycle': {
      // First the cycles the board plans into: the upcoming ones from the nearest to
      // the last, then the running one (the API orders the list by start date, so
      // filtering by status keeps that order). Then the cycles only the issues name
      // — the finished ones — so the work they carry stays reachable; they take no
      // drop, a finished cycle records what it delivered. A public share carries no
      // cycle list, so all of its groups come from the issues.
      const namedByIssues = new Map<number, string>();
      for (const issue of project.issues)
        if (issue.cycle) namedByIssues.set(issue.cycle.id, issue.cycle.name);
      for (const c of project.plannedCycles) namedByIssues.delete(c.id);
      const upcomingFirst = [
        ...project.plannedCycles.filter((c) => c.status === 'upcoming'),
        ...project.plannedCycles.filter((c) => c.status !== 'upcoming'),
      ];
      return [
        ...upcomingFirst.map((c) => ({
          key: `y${c.id}`,
          name: c.name,
          color: CYCLE_STATUS_META[c.status].color,
          assign: patchOnly({ cycleId: c.id }),
          values: [c.id, statusValue(c.status)],
        })),
        ...[...namedByIssues.entries()]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([id, name]) => ({
            key: `y${id}`,
            name,
            assign: null,
            values: [id, statusValue('completed')],
          })),
        {
          key: 'y-none',
          name: labels.noCycle,
          assign: patchOnly({ cycleId: null }),
          values: [null],
        },
      ];
    }
    case 'source': {
      // No drop can change where an issue came from, so a source group takes none.
      const sources = new Set<string>();
      for (const issue of project.issues) if (issue.source) sources.add(issue.source);
      return [
        ...[...sources]
          .map((source) => ({
            key: `s:${source}`,
            name: labels.source(source),
            assign: null,
            values: [source],
          }))
          .sort((a, b) => a.name.localeCompare(b.name)),
        { key: 's-none', name: labels.noSource, assign: null, values: [null] },
      ];
    }
    case 'none':
      return [{ key: 'all', name: '', assign: null, values: [] }];
  }
}

// One group per entry, or on a board one per name, with the ids of every entry of that
// name.
function sameNameGroups<T extends { id: number }>(
  items: T[],
  same: Map<number, number> | undefined,
): [T, number[]][] {
  if (!same) return items.map((item) => [item, [item.id]]);
  return firstsOfName(items, same).map((first) => [
    first,
    items.filter((item) => same.get(item.id) === first.id).map((item) => item.id),
  ]);
}

// The groups of a member custom field: the people and agents its scope offers, then
// the issues that hold none. A grouping naming a field the project no longer has
// keeps only that last group, which then holds every issue.
function memberGroups(
  project: ProjectDetail,
  group: CustomFieldKey,
  labels: GroupLabels,
): IssueGroup[] {
  const field = groupMemberField(group, project.customFields);
  const fieldId = customFieldId(group);
  const candidates = field ? memberCandidates(project.assignees, field.memberScope ?? 'all') : [];
  return [
    ...candidates.map((a) => ({
      key: memberGroupKey(fieldId, a.userId),
      name: a.name,
      assign: { patch: {}, fields: [{ fieldId, userId: a.userId }] },
      values: [a.userId],
    })),
    {
      key: memberGroupKey(fieldId, null),
      name: labels.noMember,
      assign: { patch: {}, fields: [{ fieldId, userId: null }] },
      values: [null],
    },
  ];
}

// The groups an active filter still lets an issue reach. Only the conditions on
// the grouping field itself that every issue meets narrow it: the rest decide which issues show, not
// which groups exist. Operators that read a date or a text never apply to a
// grouping field, so they leave the groups alone.
function allowedGroups(groups: IssueGroup[], group: GroupField, filters: FilterSet): IssueGroup[] {
  const conditions = fieldConditions(group, filters);
  if (conditions.length === 0) return groups;
  return groups.filter((g) => conditions.every((c) => valuesMatch(g.values, c)));
}

// The board's projects its filters leave reachable. An issue moved to any other would
// drop off the board, the way a drop into a group the filters exclude would.
export function reachableProjects(project: ProjectDetail, filters: FilterSet): ProjectDetail[] {
  const conditions = fieldConditions('project', filters);
  return (project.merged?.projects ?? []).filter((p) =>
    conditions.every((c) => valuesMatch([p.project.id], c)),
  );
}

const fieldConditions = (field: string, filters: FilterSet) =>
  requiredConditions(filters).filter((c) => c.field === field && isEffectiveCondition(c));

function valuesMatch(values: FilterValue[], cond: FilterCondition): boolean {
  switch (cond.op) {
    case 'is':
      return values.some((v) => cond.values.includes(v));
    case 'is_not':
      return !values.some((v) => cond.values.includes(v));
    case 'is_set':
      return hasValue(values);
    case 'is_not_set':
      return !hasValue(values);
    default:
      return true;
  }
}

// The value an issue holds for a grouping field, as a group lists it in `values`.
function groupValueOf(issue: Issue, group: GroupField): FilterValue {
  if (isCustomFieldKey(group)) return memberFieldValue(issue, customFieldId(group));
  switch (group) {
    case 'status':
    case 'statusType':
      return issue.columnId;
    case 'assignee':
      return issue.assigneeUserId;
    case 'delegate':
      return issue.delegateUserId;
    case 'source':
      return issue.source;
    case 'priority':
      return issue.priority || null;
    case 'type':
      return issue.typeId;
    case 'initiative':
      return issue.initiative?.id ?? null;
    case 'cycle':
      return issue.cycle?.id ?? null;
    case 'project':
      return issue.projectId;
    case 'none':
      return null;
  }
}

// The key of the group each issue falls in, under the chosen field: the group whose
// `values` hold the issue's value. On a board a column or a type group holds every one of
// its name.
function groupKeyFinder(
  groups: IssueGroup[],
  group: GroupField,
): (issue: Issue) => string | undefined {
  if (group === 'none') return () => groups[0]?.key;
  const keys = new Map<FilterValue, string>();
  for (const g of groups)
    for (const value of g.values) if (!keys.has(value)) keys.set(value, g.key);
  return (issue) => keys.get(groupValueOf(issue, group));
}

// Issues bucketed by group key, preserving order. The map always has an (empty)
// entry for every group in `groups`; a issue whose key is not among them is
// dropped — `groups` comes from buildGroups under the same filters the issues
// passed, so that means a group the filter excludes.
export function groupIssues<T extends Issue>(
  groups: IssueGroup[],
  issues: T[],
  group: GroupField,
): Map<string, T[]> {
  const byGroup = new Map<string, T[]>();
  for (const g of groups) byGroup.set(g.key, []);
  const keyOf = groupKeyFinder(groups, group);
  for (const issue of issues) {
    const key = keyOf(issue);
    if (key) byGroup.get(key)?.push(issue);
  }
  return byGroup;
}

// Issues bucketed two levels deep: subgroup key -> group key -> issues, order
// preserved. Every subgroup/group cell from the inputs gets an (empty) entry, so
// callers can iterate `subgroups` x `groups` without missing-key checks. Used by
// the swimlane Project and the sub-sectioned Table.
export function nestIssues<T extends Issue>(
  subgroups: IssueGroup[],
  groups: IssueGroup[],
  issues: T[],
  subgroup: GroupField,
  group: GroupField,
): Map<string, Map<string, T[]>> {
  const out = new Map<string, Map<string, T[]>>();
  for (const sg of subgroups) {
    const inner = new Map<string, T[]>();
    for (const g of groups) inner.set(g.key, []);
    out.set(sg.key, inner);
  }
  const subKeyOf = groupKeyFinder(subgroups, subgroup);
  const keyOf = groupKeyFinder(groups, group);
  for (const issue of issues) {
    const subKey = subKeyOf(issue);
    const key = keyOf(issue);
    if (subKey && key) out.get(subKey)?.get(key)?.push(issue);
  }
  return out;
}

// The key of a sub-section in a two-level grouping: primary group key + sub-group
// key, so the same sub-group value under two different groups keeps its own
// collapse state and its own drop target.
export function subgroupKey(groupKey: string, subKey: string): string {
  return `${groupKey}::${subKey}`;
}

// The create-dialog defaults a group stands for: what a drop into it would assign,
// so an issue added inside the group lands in it. Its "No …" group prefills
// nothing — an unset field is what a new issue already has.
export function groupDefaults(assign: GroupAssign | null): NewIssueDefaults {
  return {
    ...assign?.patch,
    fieldValues: (assign?.fields ?? []).flatMap((f) =>
      f.userId != null ? [{ fieldId: f.fieldId, userId: f.userId }] : [],
    ),
    ...(assign?.projectId != null && { projectId: assign.projectId }),
    ...(assign?.stateType != null && { stateType: assign.stateType }),
  };
}

// One level of a two-level cell: what its group assigns, and every issue the group holds.
interface CellLevel {
  assign: GroupAssign | null;
  issues: Issue[];
}

// What a drop into a two-level cell writes: the assigns of both groups combined. A group that
// takes no drop, such as a finished cycle, leaves the other one's assign, for its own issues only.
export function mergeAssign(a: CellLevel, b: CellLevel): GroupAssign | null {
  if (!a.assign) return b.assign && { ...b.assign, only: a.issues };
  if (!b.assign) return { ...a.assign, only: b.issues };
  return {
    patch: { ...a.assign.patch, ...b.assign.patch },
    fields: [...a.assign.fields, ...b.assign.fields],
    projectId: b.assign.projectId ?? a.assign.projectId,
    stateType: b.assign.stateType ?? a.assign.stateType,
  };
}
