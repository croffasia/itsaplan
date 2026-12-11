import type { Column, StateType } from '@/lib/api/endpoints/columns';
import type { IssuePatch } from '@/lib/api/endpoints/issues';
import type { Assignee, Project, ProjectDetail } from '@/lib/api/endpoints/projects';
import type { PermissionAction, PermissionResource, Permissions } from '@/lib/api/endpoints/roles';
import { STATE_TYPES } from '@/utils/fieldOptions';
import { viewerCan } from '@/utils/permissions';
import type { GroupAssign, NewIssueDefaults } from '@/utils/project';

// A board shows the work items of several projects as one: their columns, types, labels,
// people and issues side by side, each keeping its own ids. Everything that acts on one
// issue reads the issue's own project back with projectOfIssue.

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

// Columns in workflow order, then by their place in their own project, as Linear lays
// merged columns out.
const byWorkflow = (a: Column, b: Column) =>
  stateOrder(a.stateType) - stateOrder(b.stateType) || a.position - b.position;

// What a person may do in at least one of the projects.
function anyPermissions(details: ProjectDetail[]): Permissions {
  return Object.fromEntries(
    Object.entries(details[0].permissions).map(([resource, actions]) => [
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

// The projects as one board. Its `id` is the board's negated and its `key` names the
// board, so the collapsed groups and column widths stored per project keep each board
// apart. `ref` names no project: a call that needs one takes the issue's own project.
// Custom fields stay out: a field belongs to one project and has no counterpart in the
// others. A column stands for the columns of its name in several projects, so the board
// checks no WIP limit and no closed checklists itself: the API refuses such a move in the
// issue's project.
export function mergeProjects(
  details: ProjectDetail[],
  board: { id: number; name: string },
): ProjectDetail | null {
  if (details.length === 0) return null;
  const flags = Object.fromEntries(
    FLAGS.map((flag) => [flag, details.some((d) => d.project[flag])]),
  ) as Pick<Project, (typeof FLAGS)[number]>;
  return {
    project: {
      ...details[0].project,
      ...flags,
      id: -board.id,
      key: `board-${board.id}`,
      ref: '',
      name: board.name,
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
    merged: { projects: details },
  };
}

// A project as a board names it, with its key in front: an issue identifier starts with
// the key, so a card is matched to its project at a glance.
export const projectLabel = (project: { key: string; name: string }) =>
  `${project.key} · ${project.name}`;

// The project an issue belongs to: on a board one of its projects, otherwise the project
// itself.
export function projectOfIssue(project: ProjectDetail, projectId: number): ProjectDetail {
  return project.merged?.projects.find((p) => p.project.id === projectId) ?? project;
}

// A work item check for one issue, made in its own project: the board as a whole allows
// what any of its projects allows.
export const canOnIssue = (
  project: ProjectDetail,
  issue: { projectId: number },
  action: PermissionAction,
) => viewerCan(projectOfIssue(project, issue.projectId), 'work_items', action);

type Named = { id: number; name: string };

const nameKey = (item: { name: string }) => item.name.replace(/\s+/g, '').toLowerCase();

// A column stands for the columns of its name and state type, as on Linear: a "Ready"
// that is unstarted stays apart from a "Ready" that is completed.
const columnKey = (column: Column) => `${column.stateType}:${nameKey(column)}`;

// For each column, type and label of a board, the first one of the same name (case and
// spaces ignored, so "To Do" is "Todo"; a column also of the same state type), which
// stands for all of them: a filter value or a board column picks every one of that name.
// The first is the lowest id, so a project added later never takes its place and a stored
// filter or a collapsed column keeps naming it.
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

// The column, type or label of `target` that stands with `id` on the board, or null when
// the project has none.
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

// Whether an issue of `own` may move to `target`: the API moves an issue only between
// projects of one team, for someone who may delete it in its project and create in the
// target.
const canMoveBetween = (own: ProjectDetail, target: ProjectDetail) =>
  target.project.id !== own.project.id &&
  target.project.teamId === own.project.teamId &&
  viewerCan(own, 'work_items', 'delete') &&
  viewerCan(target, 'work_items', 'create');

export interface MoveTarget {
  target: ProjectDetail;
  columnId?: number;
}

// The column of `target` a board group stands for: the first of the group's state type, or
// the one named like the group's column. Null when the project has none, or the group is
// not a column.
export function groupColumn(
  project: ProjectDetail,
  target: ProjectDetail,
  assign: GroupAssign,
): number | null {
  if (assign.stateType != null)
    return target.columns.find((c) => c.stateType === assign.stateType)?.id ?? null;
  const id = assign.patch.columnId;
  return id == null ? null : localColumn(project, target, id);
}

// The board's other projects an issue of `own` may move to through a column group, each
// with its column for that group. `among` narrows them to the projects the board's filters
// leave reachable.
export function moveTargets(
  project: ProjectDetail,
  own: ProjectDetail,
  assign: GroupAssign,
  among: ProjectDetail[] = project.merged?.projects ?? [],
): Required<MoveTarget>[] {
  return among.flatMap((target) => {
    if (!canMoveBetween(own, target)) return [];
    const local = groupColumn(project, target, assign);
    return local == null ? [] : [{ target, columnId: local }];
  });
}

// Where a drop the issue's own project cannot take moves the issue instead: the project
// whose group it landed on, in the column the drop names when it has one, or the first
// project with the column or state type. Null when no such move is allowed.
export function dropMoveTarget(
  project: ProjectDetail,
  own: ProjectDetail,
  assign: GroupAssign,
  among?: ProjectDetail[],
): MoveTarget | null {
  if (assign.projectId != null && assign.projectId !== own.project.id) {
    const target = project.merged?.projects.find((p) => p.project.id === assign.projectId);
    if (!target || !canMoveBetween(own, target)) return null;
    return { target, columnId: groupColumn(project, target, assign) ?? undefined };
  }
  if (assign.stateType == null && assign.patch.columnId == null) return null;
  if (groupColumn(project, own, assign) != null) return null;
  return moveTargets(project, own, assign, among)[0] ?? null;
}

// An initiative belongs to one project, and the board knows it only from the issues
// linked to it.
const holdsInitiative = (project: ProjectDetail, initiativeId: number) =>
  project.issues.some((i) => i.initiative?.id === initiativeId);

const canAssign = (project: ProjectDetail, userId: string) =>
  project.assignees.some((a) => a.userId === userId && a.canAssign);

// What a new issue on the board takes into `target`: the column, type and labels of the
// same names there. What `target` has no counterpart for is left to the dialog's own
// defaults: a cycle, initiative or person of another project too.
export function localDefaults(
  project: ProjectDetail,
  target: ProjectDetail,
  defaults: NewIssueDefaults,
): NewIssueDefaults {
  const { projectId: _projectId, ...out } = defaults;
  if (out.columnId != null) out.columnId = localColumn(project, target, out.columnId) ?? undefined;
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

// Why a drop on the board cannot be written, with the name the message shows.
type DropRefusal = {
  reason: 'otherProject' | 'noColumn' | 'noType' | 'noCycle' | 'noInitiative' | 'noMember';
  name: string;
};

// The board's projects a new issue with `defaults` can be created in: the person may create
// there, and the project has the column, type, cycle, initiative and people the defaults
// name (see localDrop). `among` narrows them to the projects the board's filters leave
// reachable.
export function createTargets(
  project: ProjectDetail,
  defaults: NewIssueDefaults,
  among: ProjectDetail[] = project.merged?.projects ?? [],
): ProjectDetail[] {
  const { columnId, typeId, cycleId, initiativeId, assigneeUserId, delegateUserId } = defaults;
  const assign: GroupAssign = {
    patch: { columnId, typeId, cycleId, initiativeId, assigneeUserId, delegateUserId },
    fields: [],
    projectId: defaults.projectId,
    stateType: defaults.stateType,
  };
  return among.filter(
    (target) =>
      viewerCan(target, 'work_items', 'create') &&
      !('refused' in localDrop(project, target, assign)) &&
      (assign.stateType == null || groupColumn(project, target, assign) != null),
  );
}

// What a drop on the board writes to the issue's own project `own`: the column or type of
// the same name there. A column, type, cycle, initiative or person `own` lacks, or another
// project's group, refuses it.
export function localDrop(
  project: ProjectDetail,
  own: ProjectDetail,
  assign: GroupAssign,
): { patch: IssuePatch } | { refused: DropRefusal } {
  if (assign.projectId != null && assign.projectId !== own.project.id) {
    const name =
      project.merged?.projects.find((p) => p.project.id === assign.projectId)?.project.name ?? '';
    return { refused: { reason: 'otherProject', name } };
  }
  const patch: IssuePatch = { ...assign.patch };
  if (patch.columnId != null) {
    const id = patch.columnId;
    const local = localColumn(project, own, id);
    if (local == null) {
      const name = project.columns.find((c) => c.id === id)?.name ?? '';
      return { refused: { reason: 'noColumn', name } };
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
