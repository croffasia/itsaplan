import type { Column, StateType } from '@/lib/api/endpoints/columns';
import type { Assignee, Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { BoardField } from '@/utils/boardFields';
import type { IssuePatch } from '@/lib/api/endpoints/issues';
import type { PermissionAction, PermissionResource, Permissions } from '@/lib/api/endpoints/roles';
import { STATE_TYPES } from '@/utils/fieldOptions';
import { viewerCan } from '@/utils/permissions';
import type { GroupAssign, NewIssueDefaults } from '@/utils/project';

// All projects shows the work items of several projects as one board: their columns,
// types, labels, people and issues side by side, each keeping its own ids. Everything
// that acts on one issue reads the issue's own project back with projectOfIssue.

const FLAGS = [
  'initiativesEnabled',
  'dashboardsEnabled',
  'documentsEnabled',
  'notesEnabled',
  'cyclesEnabled',
  'subtasksEnabled',
  'checklistsEnabled',
  'issueStatsEnabled',
  'pointsEstimateEnabled',
  'timeEstimateEnabled',
  'timeLoggingEnabled',
] as const satisfies (keyof Project)[];

const stateOrder = (type: StateType) => STATE_TYPES.indexOf(type);

// Columns in workflow order, then by their place in their own project: the order the
// board lays merged columns out in, as Linear does.
const byWorkflow = (a: Column, b: Column) =>
  stateOrder(a.stateType) - stateOrder(b.stateType) || a.position - b.position;

// What a person may do in at least one of the projects.
function anyPermissions(details: ProjectDetail[]): Permissions {
  const base = details[0].permissions;
  return Object.fromEntries(
    Object.entries(base).map(([resource, actions]) => [
      resource,
      Object.fromEntries(
        Object.keys(actions).map((action) => [
          action,
          details.some((d) =>
            viewerCan(d, resource as PermissionResource, action as PermissionAction),
          ),
        ]),
      ),
    ]),
  ) as Permissions;
}

// One entry per person, who may be in several of the projects.
function uniquePeople(details: ProjectDetail[]): Assignee[] {
  const byId = new Map<string, Assignee>();
  for (const person of details.flatMap((d) => d.assignees)) {
    const seen = byId.get(person.userId);
    byId.set(
      person.userId,
      seen
        ? {
            ...seen,
            canAssign: seen.canAssign || person.canAssign,
            canReadWorkItems: seen.canReadWorkItems || person.canReadWorkItems,
          }
        : person,
    );
  }
  return [...byId.values()];
}

// What a merged board is built for: `key` keeps its display, filters and collapsed groups
// apart from other boards; `fields` are those its scope adds.
export interface MergedScope {
  key: string;
  name: string;
  fields: BoardField[];
}

// The projects as one board. `ref` and `id` name no project: a call that needs one
// takes the issue's own project. `key` is the scope's. Custom fields stay out, since a field belongs to one
// project and has no counterpart in the others. A column of the board stands for the
// columns of its name in several projects, so the board checks no WIP limit and no
// closed checklists itself: the API refuses such a move in the issue's project.
export function mergeProjects(details: ProjectDetail[], scope: MergedScope): ProjectDetail | null {
  if (details.length === 0) return null;
  const first = details[0];
  const flags = Object.fromEntries(
    FLAGS.map((flag) => [flag, details.some((d) => d.project[flag])]),
  ) as Pick<Project, (typeof FLAGS)[number]>;
  return {
    project: {
      ...first.project,
      ...flags,
      id: 0,
      key: scope.key,
      ref: '',
      name: scope.name,
      description: '',
      availableFeatures: [...new Set(details.flatMap((d) => d.project.availableFeatures))],
      requireClosedChecklists: false,
      archivedAt: null,
    },
    columns: details
      .flatMap((d) => d.columns)
      .map((c) => ({ ...c, wipLimit: null }))
      .sort(byWorkflow),
    issueTypes: details.flatMap((d) => d.issueTypes),
    labels: details.flatMap((d) => d.labels),
    labelGroups: details.flatMap((d) => d.labelGroups),
    assignees: uniquePeople(details),
    customFields: [],
    issueTemplates: [],
    viewer: {
      role: details.every((d) => d.viewer.role === 'owner') ? 'owner' : 'member',
      teamRole: null,
      via: 'member',
    },
    permissions: anyPermissions(details),
    sharingEnabled: false,
    issues: details.flatMap((d) => d.issues),
    plannedCycles: details.flatMap((d) => d.plannedCycles),
    merged: { projects: details, fields: scope.fields },
  };
}

// What a board keeps its collapsed groups under: a project's id, the merged board's key.
export const boardStateId = (project: ProjectDetail): number | string =>
  project.merged ? project.project.key : project.project.id;

// The project an issue belongs to: on a merged board one of its projects, otherwise
// the project itself.
export function projectOfIssue(project: ProjectDetail, projectId: number): ProjectDetail {
  return project.merged?.projects.find((p) => p.project.id === projectId) ?? project;
}

// A work item check for one issue, made in its own project: the merged board allows what
// any of its projects allows.
export const canOnIssue = (
  project: ProjectDetail,
  issue: { projectId: number },
  action: PermissionAction,
) => viewerCan(projectOfIssue(project, issue.projectId), 'work_items', action);

type Named = { id: number; name: string };

const nameKey = (item: { name: string }) => item.name.trim().toLowerCase();

// A column stands for the columns of its name and state type, as on Linear: a
// "Ready" that is unstarted stays apart from a "Ready" that is completed.
const columnKey = (column: Column) => `${column.stateType}:${nameKey(column)}`;

export const sameColumn = (a: Column, b: Column) => columnKey(a) === columnKey(b);

// For each column, type and label of a merged board, the first one of the same name
// (case and surrounding spaces ignored; a column also of the same state type), which
// stands for all of them: a filter value or a board column picks every one of that name.
// The first is the oldest, the lowest id: a project added later never takes its place, so
// a stored filter or a collapsed column keeps naming it.
export interface SameName {
  columns: Map<number, number>;
  types: Map<number, number>;
  labels: Map<number, number>;
}

function toFirstOfName<T extends Named>(
  items: T[],
  key: (item: T) => string = nameKey,
): Map<number, number> {
  const first = new Map<string, number>();
  for (const item of items) {
    const seen = first.get(key(item));
    if (seen === undefined || item.id < seen) first.set(key(item), item.id);
  }
  return new Map(items.map((item) => [item.id, first.get(key(item))!]));
}

const sameNames = new WeakMap<ProjectDetail, SameName>();

// Null on a single project, where every id stands for itself.
export function sameName(project: ProjectDetail): SameName | null {
  if (!project.merged) return null;
  let found = sameNames.get(project);
  if (!found) {
    found = {
      columns: toFirstOfName(project.columns, columnKey),
      types: toFirstOfName(project.issueTypes),
      labels: toFirstOfName(project.labels),
    };
    sameNames.set(project, found);
  }
  return found;
}

// The entries that stand for their name: one per name, in list order.
export function firstsOfName<T extends { id: number }>(items: T[], same: Map<number, number>) {
  return items.filter((item) => same.get(item.id) === item.id);
}

// The column, type or label of `target` that stands with `id` on the merged board, or
// null when the project has none.
function localId<T extends Named>(
  items: T[],
  target: T[],
  id: number,
  key: (item: T) => string = nameKey,
): number | null {
  const item = items.find((each) => each.id === id);
  if (!item) return null;
  return target.find((each) => key(each) === key(item))?.id ?? null;
}

const localColumn = (project: ProjectDetail, target: ProjectDetail, id: number) =>
  localId(project.columns, target.columns, id, columnKey);

function firstColumnOf(project: ProjectDetail, type: StateType): Column | undefined {
  return project.columns
    .filter((c) => c.stateType === type)
    .sort((a, b) => a.position - b.position)[0];
}

// What a new issue on the merged board takes into `target`: the column, type and labels
// of the same names there, and the first column of the state type its group stands for.
// What `target` has no counterpart for is left to the dialog's own defaults: a cycle,
// initiative or person of another project too.
export function localDefaults(
  project: ProjectDetail,
  target: ProjectDetail,
  defaults: NewIssueDefaults,
): NewIssueDefaults {
  const { projectId: _projectId, stateType, ...out } = defaults;
  if (out.columnId != null) out.columnId = localColumn(project, target, out.columnId) ?? undefined;
  if (stateType) out.columnId = firstColumnOf(target, stateType)?.id;
  if (out.typeId != null)
    out.typeId = localId(project.issueTypes, target.issueTypes, out.typeId) ?? undefined;
  if (out.labelIds) {
    out.labelIds = out.labelIds.flatMap((id) => {
      const local = localId(project.labels, target.labels, id);
      return local == null ? [] : [local];
    });
  }
  if (out.cycleId != null && !target.plannedCycles.some((c) => c.id === out.cycleId))
    delete out.cycleId;
  if (out.initiativeId != null && !holdsInitiative(target, out.initiativeId))
    delete out.initiativeId;
  if (out.assigneeUserId != null && !canAssign(target, out.assigneeUserId))
    delete out.assigneeUserId;
  if (out.delegateUserId != null && !canAssign(target, out.delegateUserId))
    delete out.delegateUserId;
  return out;
}

// An initiative belongs to one project, and the board knows it only from the issues
// linked to it.
const holdsInitiative = (project: ProjectDetail, initiativeId: number) =>
  project.issues.some((i) => i.initiative?.id === initiativeId);

const canAssign = (project: ProjectDetail, userId: string) =>
  project.assignees.some((a) => a.userId === userId && a.canAssign);

// Why a drop on the merged board cannot be written, with what the message names.
export type DropRefusal =
  | { reason: 'otherTeam' }
  | { reason: 'noMove' }
  | {
      reason: 'noColumn' | 'noType' | 'noCycle' | 'noInitiative' | 'noMember' | 'noCreate';
      name: string;
    }
  | { reason: 'noStateType'; stateType: StateType };

// What a drop on the merged board writes to the issue's own project `own`: the
// column, type or state type of the same name there. A column its project lacks moves
// the issue to a project of its team that has one, as Linear does; so does a drop on
// another project's group. A move between teams is refused: the API moves an issue
// only within its team, and only for someone who may delete it in its project and create
// in the target.
export function localDrop(
  project: ProjectDetail,
  own: ProjectDetail,
  assign: GroupAssign,
):
  | { patch: IssuePatch }
  | { move: { targets: Project[]; column: Column | null } }
  | { refused: DropRefusal } {
  const mayMove = viewerCan(own, 'work_items', 'delete');
  const moveTo = (keep: (p: ProjectDetail) => boolean) =>
    (project.merged?.projects ?? [])
      .filter(
        (p) =>
          p !== own &&
          p.project.teamId === own.project.teamId &&
          viewerCan(p, 'work_items', 'create') &&
          keep(p),
      )
      .map((p) => p.project);

  if (assign.projectId != null && assign.projectId !== own.project.id) {
    const target = project.merged?.projects.find((p) => p.project.id === assign.projectId);
    if (!target || target.project.teamId !== own.project.teamId)
      return { refused: { reason: 'otherTeam' } };
    if (!mayMove) return { refused: { reason: 'noMove' } };
    if (!viewerCan(target, 'work_items', 'create'))
      return { refused: { reason: 'noCreate', name: target.project.name } };
    return { move: { targets: [target.project], column: null } };
  }

  const patch: IssuePatch = { ...assign.patch };
  if (assign.stateType) {
    const column = firstColumnOf(own, assign.stateType);
    if (!column) return { refused: { reason: 'noStateType', stateType: assign.stateType } };
    patch.columnId = column.id;
  } else if (patch.columnId != null) {
    const id = patch.columnId;
    const local = localColumn(project, own, id);
    if (local == null) {
      const column = project.columns.find((c) => c.id === id) ?? null;
      const targets = mayMove ? moveTo((p) => localColumn(project, p, id) != null) : [];
      return targets.length > 0
        ? { move: { targets, column } }
        : { refused: { reason: 'noColumn', name: column?.name ?? '' } };
    }
    patch.columnId = local;
  }
  if (patch.typeId != null) {
    const id = patch.typeId;
    const local = localId(project.issueTypes, own.issueTypes, id);
    if (local == null) {
      const name = project.issueTypes.find((t) => t.id === id)?.name ?? '';
      return { refused: { reason: 'noType', name } };
    }
    patch.typeId = local;
  }
  if (patch.cycleId != null && !own.plannedCycles.some((c) => c.id === patch.cycleId)) {
    const name = project.plannedCycles.find((c) => c.id === patch.cycleId)?.name ?? '';
    return { refused: { reason: 'noCycle', name } };
  }
  if (patch.initiativeId != null && !holdsInitiative(own, patch.initiativeId)) {
    const id = patch.initiativeId;
    const name = project.issues.find((i) => i.initiative?.id === id)?.initiative?.title ?? '';
    return { refused: { reason: 'noInitiative', name } };
  }
  for (const userId of [patch.assigneeUserId, patch.delegateUserId]) {
    if (userId != null && !canAssign(own, userId)) {
      const name = project.assignees.find((a) => a.userId === userId)?.name ?? '';
      return { refused: { reason: 'noMember', name } };
    }
  }
  return { patch };
}
