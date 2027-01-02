import {
  db,
  favorite,
  initiative,
  initiativeLabel,
  issue,
  label,
  labelGroup,
  project,
  projectColumn,
  team,
  user,
} from '@repo/db';
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  ilike,
  inArray,
  isNull,
  lte,
  notExists,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from 'drizzle-orm';
import { rowSide } from '#modules/issues/activity';
import { projectRefSql, teamRef } from '#modules/teams/ref';
import { seesWorkspace } from '#modules/workspaces/service';
import { HttpError, iso, likePattern, num, storable } from '#shared/lib';
import { getLimits } from '#shared/limits';
import { healthSql, type Health } from './health';
import {
  NO_REACH,
  holdingIssuesOf,
  initiativeIssueProjects,
  initiativeReach,
  reachableFromProject,
  reachesTeam,
  visibleInitiatives,
  type InitiativeReach,
} from './access';
import { recordActivity, logInitiativeUpdate, type InitiativeSnapshot } from './activity';

// Data access for initiatives. An initiative belongs to its workspace, is led by one of its
// teams or by none (a global one), and holds issues of any of its projects through
// issue.initiative_id. status is a fixed lifecycle enum; progress and health are derived
// from the linked issues' states and are not stored, and count only the issues the viewer
// sees (initiativeIssueProjects). Who sees and changes one is in ./access.

export interface InitiativeProgress {
  completed: number;
  canceled: number;
  total: number;
}

export interface InitiativeProject {
  id: number;
  key: string;
  ref: string;
  name: string;
}

export interface InitiativeTeam {
  id: number;
  name: string;
  ref: string;
  image: string | null;
}

export interface InitiativeRow {
  id: number;
  workspaceId: number;
  teamId: number | null;
  team: InitiativeTeam | null;
  // The projects holding its issues that the viewer sees.
  projects: InitiativeProject[];
  title: string;
  description: string;
  status: string;
  ownerUserId: string | null;
  owner: { id: string; name: string; image: string | null } | null;
  priority: string | null;
  startDate: string | null;
  targetDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
  labelIds: number[];
  labels: InitiativeLabel[];
  progress: InitiativeProgress;
  health: Health | null;
  favorite: boolean;
  // Whether the viewer may change it, and delete it.
  editable: boolean;
  deletable: boolean;
}

const INITIATIVE_STATUSES = ['active', 'planned', 'proposed', 'completed', 'canceled'];

// The statuses an issue can be linked to, and those a list shows unless asked for more.
// A completed or canceled initiative is not offered, but stays listed through `include`
// when an issue already links to it.
const OPEN_STATUSES = ['active', 'planned', 'proposed'];

// What a list reads: a project's initiatives, or Home's in one workspace. `visible` is the
// viewer's initiativeIssueProjects of that workspace, `editing` and `deleting` their reach for
// those actions.
export interface InitiativeScope {
  where: SQL;
  visible: number[];
  editing: InitiativeReach;
  deleting: InitiativeReach;
}

function ledByTeamsOf(projectIds: number[]): SQL {
  const teams = db
    .select({ id: project.teamId })
    .from(project)
    .where(inArray(project.id, projectIds));
  return inArray(initiative.teamId, teams);
}

// The initiatives these projects list: those holding their issues, and those their teams lead
// with no issue in an open project of the team. A project archived or with initiatives off does
// not count, so an initiative is never missing from every open project of its team.
function projectInitiatives(projectIds: number[]): SQL {
  const listedForIssues = db
    .select({ one: sql`1` })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .where(
      and(
        eq(issue.initiativeId, initiative.id),
        eq(project.teamId, initiative.teamId),
        isNull(project.archivedAt),
        eq(project.initiativesEnabled, true),
      ),
    );
  return or(
    holdingIssuesOf(projectIds),
    and(ledByTeamsOf(projectIds), notExists(listedForIssues)),
  )!;
}

// The issue counts each row's progress is read from, as a lateral subquery. An archived
// issue left unfinished is off the board, so it is not work the initiative still has to
// do; a finished one still counts.
function progressOf(visible: number[]) {
  return db
    .select({
      total:
        sql<number>`count(*) filter (where ${issue.archivedAt} is null or ${projectColumn.stateType} in ('completed', 'canceled'))`
          .mapWith(Number)
          .as('total'),
      completed: sql<number>`count(*) filter (where ${projectColumn.stateType} = 'completed')`
        .mapWith(Number)
        .as('completed'),
      canceled: sql<number>`count(*) filter (where ${projectColumn.stateType} = 'canceled')`
        .mapWith(Number)
        .as('canceled'),
    })
    .from(issue)
    .innerJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(and(eq(issue.initiativeId, initiative.id), inArray(issue.projectId, visible)))
    .as('progress');
}

type Progress = ReturnType<typeof progressOf>;

function healthOf(progress: Progress) {
  return healthSql({
    total: progress.total,
    completed: progress.completed,
    canceled: progress.canceled,
    startDate: initiative.startDate,
    targetDate: initiative.targetDate,
    createdAt: initiative.createdAt,
  });
}

export interface InitiativeLabel {
  id: number;
  name: string;
  color: string;
}

// Labels come from several projects, so each row carries its name and color.
async function labelsFor(initiativeIds: number[]): Promise<Map<number, InitiativeLabel[]>> {
  const out = new Map<number, InitiativeLabel[]>();
  if (initiativeIds.length === 0) return out;
  const rows = await db
    .select({
      initiativeId: initiativeLabel.initiativeId,
      id: label.id,
      name: label.name,
      color: label.color,
    })
    .from(initiativeLabel)
    .innerJoin(label, eq(label.id, initiativeLabel.labelId))
    .where(inArray(initiativeLabel.initiativeId, initiativeIds))
    .orderBy(asc(label.name), asc(label.id));
  for (const { initiativeId, ...one } of rows) {
    const list = out.get(initiativeId);
    if (list) list.push(one);
    else out.set(initiativeId, [one]);
  }
  return out;
}

async function favoritesFor(initiativeIds: number[], userId?: string | null): Promise<Set<number>> {
  const out = new Set<number>();
  if (!userId || initiativeIds.length === 0) return out;
  const rows = await db
    .select({ initiativeId: favorite.initiativeId })
    .from(favorite)
    .where(and(inArray(favorite.initiativeId, initiativeIds), eq(favorite.userId, userId)));
  for (const r of rows) if (r.initiativeId !== null) out.add(r.initiativeId);
  return out;
}

const projectFields = {
  id: project.id,
  key: project.key,
  ref: projectRefSql,
  name: project.name,
};

// The visible projects holding each initiative's issues, by name.
async function projectsFor(
  initiativeIds: number[],
  visible: number[],
): Promise<Map<number, InitiativeProject[]>> {
  const out = new Map<number, InitiativeProject[]>();
  if (initiativeIds.length === 0 || visible.length === 0) return out;
  const held = await db
    .selectDistinct({ initiativeId: issue.initiativeId, ...projectFields })
    .from(issue)
    .innerJoin(project, eq(project.id, issue.projectId))
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(inArray(issue.initiativeId, initiativeIds), inArray(issue.projectId, visible)))
    .orderBy(project.name);
  for (const { initiativeId, ...p } of held) {
    if (initiativeId == null) continue;
    const list = out.get(initiativeId);
    if (list) list.push(p);
    else out.set(initiativeId, [p]);
  }
  return out;
}

// Sortable columns. Progress and health are not: they are read per row.
export type InitiativeSort =
  'title' | 'priority' | 'targetDate' | 'startDate' | 'owner' | 'createdAt' | 'updatedAt';

export interface InitiativeFilter {
  statuses?: string[];
  search?: string;
  // 'none' matches an initiative without one, in each of these. `labels` holds label ids,
  // `teams` the lead team ids, where 'none' is a global initiative.
  owners?: string[];
  priorities?: string[];
  teams?: string[];
  labels?: string[];
  healths?: string[];
}

export interface ListInitiativesOpts extends InitiativeFilter {
  sort?: InitiativeSort;
  dir?: 'asc' | 'desc';
  limit: number;
  offset: number;
}

export interface InitiativeListPage {
  items: InitiativeRow[];
  total: number;
}

// Priority is a text column with no natural sort order; rank it by severity so a
// priority sort reads urgent → low, with unset last.
const PRIORITY_ORDER = sql`case ${initiative.priority}
  when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 when 'low' then 3 else 4 end`;

function orderExpr(sort: InitiativeSort) {
  switch (sort) {
    case 'title':
      return initiative.title;
    case 'priority':
      return PRIORITY_ORDER;
    case 'targetDate':
      return initiative.targetDate;
    case 'startDate':
      return initiative.startDate;
    case 'owner':
      return user.name;
    case 'createdAt':
      return initiative.createdAt;
    case 'updatedAt':
      return initiative.updatedAt;
  }
}

// Any of the values, where 'none' matches null.
function withNone(values: string[] | undefined, column: SQLWrapper) {
  if (!values?.length) return undefined;
  const set = values.filter((v) => v !== 'none');
  return or(
    set.length ? inArray(sql`${column}`, set) : undefined,
    values.includes('none') ? sql`${column} is null` : undefined,
  );
}

function inTeams(values: string[] | undefined) {
  if (!values?.length) return undefined;
  const ids = values.filter((v) => v !== 'none').map(Number);
  return or(
    ids.length ? inArray(initiative.teamId, ids) : undefined,
    values.includes('none') ? isNull(initiative.teamId) : undefined,
  );
}

const labelIdsOf = (values: string[] | undefined) =>
  (values ?? []).map(Number).filter((id) => Number.isInteger(id));

function inLabels(values: string[] | undefined) {
  if (!values?.length) return undefined;
  const ids = labelIdsOf(values);
  const held = (where?: SQL) =>
    db
      .select({ one: sql`1` })
      .from(initiativeLabel)
      .where(and(eq(initiativeLabel.initiativeId, initiative.id), where));
  return or(
    ids.length ? exists(held(inArray(initiativeLabel.labelId, ids))) : undefined,
    values.includes('none') ? notExists(held()) : undefined,
  );
}

function filterWhere(filter: InitiativeFilter, progress: Progress): SQL | undefined {
  const search = filter.search?.trim();
  return and(
    filter.statuses?.length ? inArray(initiative.status, filter.statuses) : undefined,
    search ? ilike(initiative.title, likePattern(storable(search))) : undefined,
    withNone(filter.owners, initiative.ownerUserId),
    withNone(filter.priorities, initiative.priority),
    inTeams(filter.teams),
    inLabels(filter.labels),
    withNone(filter.healths, healthOf(progress)),
  );
}

type ListOrder = Pick<ListInitiativesOpts, 'sort' | 'dir'>;

// The label groups each initiative is in, one row per group. Labels come from several projects,
// so those of one name, case and spaces ignored, make one group, whose key is their ids: the
// `labels` filter that reads the group alone. With that filter set, only its labels make groups.
function labelGroupsOf(scope: InitiativeScope, filter: InitiativeFilter) {
  const ids = labelIdsOf(filter.labels);
  const listed = ids.length ? inArray(label.id, ids) : undefined;
  const nameKey = sql<string>`lower(regexp_replace(${label.name}, '\\s+', '', 'g'))`;
  const names = db
    .select({
      name: nameKey.as('label_name'),
      key: sql<string>`array_to_string(array_agg(distinct ${label.id}), ',')`.as('label_key'),
    })
    .from(initiative)
    .innerJoin(initiativeLabel, eq(initiativeLabel.initiativeId, initiative.id))
    .innerJoin(label, eq(label.id, initiativeLabel.labelId))
    .where(and(scope.where, listed))
    .groupBy(nameKey)
    .as('label_names');
  return db
    .selectDistinct({
      initiativeId: initiativeLabel.initiativeId,
      name: names.name,
      key: names.key,
    })
    .from(initiativeLabel)
    .innerJoin(label, eq(label.id, initiativeLabel.labelId))
    .innerJoin(names, eq(names.name, nameKey))
    .where(listed)
    .as('label_groups');
}

type LabelGroups = ReturnType<typeof labelGroupsOf>;

// The value a grouping splits the list by, 'none' for an initiative without one.
function groupValue(
  grouping: InitiativeGrouping,
  labelGroups: LabelGroups,
  progress: Progress,
): SQL<string> {
  switch (grouping) {
    case 'health':
      return sql`coalesce(${healthOf(progress)}, 'none')`;
    case 'status':
      return sql`${initiative.status}`;
    case 'priority':
      return sql`coalesce(${initiative.priority}, 'none')`;
    case 'owner':
      return sql`coalesce(${initiative.ownerUserId}, 'none')`;
    case 'team':
      return sql`coalesce(${initiative.teamId}::text, 'none')`;
    case 'label':
      return sql`coalesce(${labelGroups.key}, 'none')`;
    case 'none':
      return sql`'all'`;
  }
}

// Owners and labels by name, teams by name after the global initiatives. Status and priority
// groups keep the fixed order of fixedGroupKeys.
function groupOrder(grouping: InitiativeGrouping, labelGroups: LabelGroups): SQL {
  switch (grouping) {
    case 'owner':
      return sql`${user.name} asc nulls last, ${initiative.ownerUserId}`;
    case 'team':
      return sql`${team.name} asc nulls first, ${initiative.teamId}`;
    case 'label':
      return sql`${labelGroups.name} asc nulls last`;
    default:
      return sql`1`;
  }
}

// A chosen sort orders by that column (nulls last); the default is the manual position. The
// id breaks ties for a stable page order.
function rowOrder({ sort, dir }: ListOrder): SQL {
  if (!sort) return sql`${initiative.position} asc, ${initiative.id} desc`;
  return sql`${orderExpr(sort)} ${dir === 'desc' ? sql`desc` : sql`asc`} nulls last, ${initiative.id} desc`;
}

// The rows of a list in groups, in one query: in each group those ranked after
// `window.offset`, up to `window.limit`, or every row without a window, with the group's
// total. Progress is counted for the rows returned only, unless a health filter needs it for
// every row. A group with no row in the window is left out. An initiative with several labels
// is in the group of each.
async function readGroups(
  scope: InitiativeScope,
  grouping: InitiativeGrouping,
  opts: InitiativeFilter & ListOrder,
  window: { limit: number; offset: number } | null,
  userId?: string | null,
): Promise<InitiativeGroup[]> {
  const labelGroups = labelGroupsOf(scope, opts);
  const filtering = progressOf(scope.visible);
  const value = groupValue(grouping, labelGroups, filtering);
  const order = groupOrder(grouping, labelGroups);
  let ranked = db
    .select({
      id: sql<number>`${initiative.id}`.as('ranked_id'),
      key: sql<string>`${value}`.as('group_key'),
      groupRank: sql<number>`dense_rank() over (order by ${order})`.as('group_rank'),
      rank: sql<number>`row_number() over (partition by ${value} order by ${rowOrder(opts)})`.as(
        'row_rank',
      ),
      total: sql<number>`count(*) over (partition by ${value})`.mapWith(Number).as('group_total'),
    })
    .from(initiative)
    .leftJoin(user, eq(user.id, initiative.ownerUserId))
    .leftJoin(team, eq(team.id, initiative.teamId))
    .$dynamic();
  if (grouping === 'label') {
    ranked = ranked.leftJoin(labelGroups, eq(labelGroups.initiativeId, initiative.id));
  }
  if (opts.healths?.length || grouping === 'health')
    ranked = ranked.innerJoinLateral(filtering, sql`true`);
  const page = ranked.where(and(scope.where, filterWhere(opts, filtering))).as('ranked');

  const progress = progressOf(scope.visible);
  const rows = await db
    .select({
      key: page.key,
      groupTotal: page.total,
      row: initiative,
      ownerName: user.name,
      ownerImage: user.image,
      teamName: team.name,
      teamSlug: team.slug,
      teamImage: team.image,
      total: progress.total,
      completed: progress.completed,
      canceled: progress.canceled,
      health: healthOf(progress),
    })
    .from(page)
    .innerJoin(initiative, eq(initiative.id, page.id))
    .innerJoinLateral(progress, sql`true`)
    .leftJoin(user, eq(user.id, initiative.ownerUserId))
    .leftJoin(team, eq(team.id, initiative.teamId))
    .where(
      window
        ? and(gt(page.rank, window.offset), lte(page.rank, window.offset + window.limit))
        : undefined,
    )
    .orderBy(page.groupRank, page.key, page.rank);

  const rowIds = rows.map((r) => r.row.id);
  const [labels, favorites, projects] = await Promise.all([
    labelsFor(rowIds),
    favoritesFor(rowIds, userId),
    projectsFor(rowIds, scope.visible),
  ]);
  const groups = new Map<string, InitiativeGroup>();
  for (const {
    key,
    groupTotal,
    row,
    ownerName,
    ownerImage,
    teamName,
    teamSlug,
    teamImage,
    health,
    ...progressRow
  } of rows) {
    let group = groups.get(key);
    if (!group) groups.set(key, (group = { key, items: [], total: groupTotal }));
    group.items.push({
      id: row.id,
      workspaceId: row.workspaceId,
      teamId: row.teamId,
      team:
        row.teamId != null && teamName != null
          ? {
              id: row.teamId,
              name: teamName,
              ref: teamRef({ id: row.teamId, slug: teamSlug }),
              image: teamImage,
            }
          : null,
      projects: projects.get(row.id) ?? [],
      title: row.title,
      description: row.description,
      status: row.status,
      ownerUserId: row.ownerUserId,
      owner:
        row.ownerUserId && ownerName != null
          ? { id: row.ownerUserId, name: ownerName, image: ownerImage }
          : null,
      priority: row.priority,
      startDate: row.startDate,
      targetDate: row.targetDate,
      position: num(row.position),
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
      labelIds: (labels.get(row.id) ?? []).map((one) => one.id),
      labels: labels.get(row.id) ?? [],
      progress: progressRow,
      health,
      favorite: favorites.has(row.id),
      editable: reachesTeam(scope.editing, row.teamId),
      deletable: reachesTeam(scope.deleting, row.teamId),
    });
  }
  return [...groups.values()];
}

async function countInitiatives(scope: InitiativeScope, filter: InitiativeFilter) {
  const progress = progressOf(scope.visible);
  let query = db.select({ total: count() }).from(initiative).$dynamic();
  if (filter.healths?.length) query = query.innerJoinLateral(progress, sql`true`);
  const [{ total }] = await query.where(and(scope.where, filterWhere(filter, progress)));
  return total;
}

export async function listInitiatives(
  scope: InitiativeScope,
  opts: ListInitiativesOpts,
  userId?: string | null,
): Promise<InitiativeListPage> {
  const [group] = await readGroups(scope, 'none', opts, opts, userId);
  if (group) return { items: group.items, total: group.total };
  // A page past the end has no row to carry the total.
  return { items: [], total: opts.offset > 0 ? await countInitiatives(scope, opts) : 0 };
}

export type InitiativeGrouping =
  'status' | 'priority' | 'owner' | 'team' | 'label' | 'health' | 'none';

export interface InitiativeGroup extends InitiativeListPage {
  key: string;
}

const PRIORITY_KEYS = ['urgent', 'high', 'medium', 'low', 'none'];

// The ones that need attention first.
const HEALTH_KEYS = ['off_track', 'at_risk', 'on_track', 'none'];

// The groups a list has even when they are empty, in their order: one per status listed,
// one per priority or health the filter allows, and the single group of an ungrouped list.
function fixedGroupKeys(
  grouping: InitiativeGrouping,
  filter: InitiativeFilter & { statuses: string[] },
): string[] | null {
  switch (grouping) {
    case 'status':
      return INITIATIVE_STATUSES.filter((s) => filter.statuses.includes(s));
    case 'priority':
      return PRIORITY_KEYS.filter(
        (p) => !filter.priorities?.length || filter.priorities.includes(p),
      );
    case 'health':
      return HEALTH_KEYS.filter((h) => !filter.healths?.length || filter.healths.includes(h));
    case 'none':
      return ['all'];
    default:
      return null;
  }
}

// The first page of each group, for a list that shows its groups one under another and
// loads more of one through listInitiatives, narrowed by the group's key. Lists the open
// statuses unless the filter names others. A status, a priority or a health list has a group
// for each value, empty ones too; an owner, a team or a label list only those with initiatives.
export async function listInitiativeGroups(
  scope: InitiativeScope,
  grouping: InitiativeGrouping,
  opts: Omit<ListInitiativesOpts, 'offset'>,
  userId?: string | null,
): Promise<InitiativeGroup[]> {
  const listed = { ...opts, statuses: opts.statuses?.length ? opts.statuses : OPEN_STATUSES };
  const groups = await readGroups(
    scope,
    grouping,
    listed,
    { limit: opts.limit, offset: 0 },
    userId,
  );
  const keys = fixedGroupKeys(grouping, listed);
  if (!keys) return groups;
  const byKey = new Map(groups.map((group) => [group.key, group]));
  return keys.map((key) => byKey.get(key) ?? { key, items: [], total: 0 });
}

// The open initiatives `userId` owns in the scope that wait for them: those off track, and
// those whose target date is on or before `dueTo`, past ones included. Soonest target first.
export async function listInitiativesAwaitingOwner(
  scope: InitiativeScope,
  userId: string,
  dueTo: string,
): Promise<InitiativeRow[]> {
  const owned = {
    owners: [userId],
    statuses: OPEN_STATUSES,
    sort: 'targetDate' as const,
    dir: 'asc' as const,
  };
  const dueBy = { ...scope, where: and(scope.where, lte(initiative.targetDate, dueTo))! };
  const [offTrack, due] = await Promise.all([
    readGroups(scope, 'none', { ...owned, healths: ['off_track'] }, null, userId),
    readGroups(dueBy, 'none', owned, null, userId),
  ]);
  const byId = new Map([...offTrack, ...due].flatMap((group) => group.items).map((i) => [i.id, i]));
  // Off track takes a target date, so every row has one.
  return [...byId.values()].sort(
    (a, b) => (a.targetDate ?? '').localeCompare(b.targetDate ?? '') || a.id - b.id,
  );
}

export async function projectPlace(
  projectId: number,
): Promise<{ teamId: number; workspaceId: number }> {
  const [row] = await db
    .select({ teamId: project.teamId, workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  if (!row) throw new HttpError(404, 'Project not found');
  return row;
}

// The scope of one project's lists, for the viewer.
export async function projectScope(
  projectId: number,
  userId: string,
  headers?: Headers,
): Promise<InitiativeScope> {
  const { workspaceId } = await projectPlace(projectId);
  const [visible, editing, deleting] = await Promise.all([
    initiativeIssueProjects(workspaceId, userId, headers),
    initiativeReach(workspaceId, userId, 'edit', headers),
    initiativeReach(workspaceId, userId, 'delete', headers),
  ]);
  return { where: projectInitiatives([projectId]), visible, editing, deleting };
}

// The scope of Home's lists in one workspace, for the viewer: the initiatives they see, or
// with `ids` those of them these projects list.
export async function homeScope(
  workspaceId: number,
  userId: string,
  ids: number[] | null,
  headers?: Headers,
): Promise<InitiativeScope> {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, 'Workspace not found');
  const [reach, visible, editing, deleting] = await Promise.all([
    initiativeReach(workspaceId, userId, 'read', headers),
    initiativeIssueProjects(workspaceId, userId, headers),
    initiativeReach(workspaceId, userId, 'edit', headers),
    initiativeReach(workspaceId, userId, 'delete', headers),
  ]);
  // Any other project would tell whether it holds an initiative's issues.
  const picked = ids?.filter((id) => reach.projects.includes(id));
  return {
    where: and(
      visibleInitiatives(workspaceId, reach),
      picked ? projectInitiatives(picked) : undefined,
    )!,
    visible,
    editing,
    deleting,
  };
}

// `headers` keep an agent's run to its projects, in the projects and progress it reads too.
export async function getInitiative(
  id: number,
  userId?: string | null,
  headers?: Headers,
): Promise<InitiativeRow | null> {
  const [found] = await db
    .select({ workspaceId: initiative.workspaceId })
    .from(initiative)
    .where(eq(initiative.id, id));
  if (!found) return null;
  const [visible, editing, deleting] = userId
    ? await Promise.all([
        initiativeIssueProjects(found.workspaceId, userId, headers),
        initiativeReach(found.workspaceId, userId, 'edit', headers),
        initiativeReach(found.workspaceId, userId, 'delete', headers),
      ])
    : [[], NO_REACH, NO_REACH];
  const page = await listInitiatives(
    { where: eq(initiative.id, id), visible, editing, deleting },
    { limit: 1, offset: 0 },
    userId,
  );
  return page.items[0] ?? null;
}

export interface InitiativeOption {
  id: number;
  title: string;
  status: string;
  teamId: number | null;
}

const optionFields = {
  id: initiative.id,
  title: initiative.title,
  status: initiative.status,
  teamId: initiative.teamId,
};

// The initiatives among ids in the scope.
export async function listInitiativeOptionsByIds(
  scope: InitiativeScope,
  ids: number[],
): Promise<InitiativeOption[]> {
  if (ids.length === 0) return [];
  return db
    .select(optionFields)
    .from(initiative)
    .where(and(scope.where, inArray(initiative.id, ids)));
}

// The open initiatives a project lists, as options for its filters and widgets. Title and
// status only, without the progress and health the list computes per row. `include` names the
// ones already chosen: they stay once closed, or listed by another project of the team only.
export async function listInitiativeOptions(
  projectId: number,
  { search, include }: { search?: string; include: number[] },
): Promise<InitiativeOption[]> {
  const title = search?.trim();
  const open = and(
    inArray(initiative.status, OPEN_STATUSES),
    title ? ilike(initiative.title, likePattern(storable(title))) : undefined,
  );
  const chosen = and(
    inArray(initiative.id, include),
    or(ledByTeamsOf([projectId]), holdingIssuesOf([projectId])),
  );
  // The included ones are ordered first so the row cap can never drop them: they are what
  // labels the picker trigger.
  const order = [asc(initiative.position), desc(initiative.id)];
  if (include.length) order.unshift(desc(inArray(initiative.id, include)));
  return db
    .select(optionFields)
    .from(initiative)
    .where(or(and(projectInitiatives([projectId]), open), chosen))
    .orderBy(...order)
    .limit(50);
}

export interface InitiativePick {
  id: number;
  title: string;
  status: string;
  team: InitiativeTeam | null;
}

const SUGGESTED_PICKS = 5;
const SEARCHED_PICKS = 20;

// When an initiative last moved: its own change or one of an issue it holds.
const lastActivity = sql`greatest(${initiative.updatedAt}, (select max(${issue.updatedAt}) from ${issue} where ${issue.initiativeId} = ${initiative.id}))`;

// The open initiatives an issue can join, most recently active first, for the picker on an
// issue. Without a search, the 5 of the project (`projectId`) or of the workspace the
// person sees; a search runs over every one the person reaches.
export async function pickInitiatives(
  workspaceId: number,
  userId: string,
  { projectId, search }: { projectId?: number; search?: string },
  headers?: Headers,
): Promise<InitiativePick[]> {
  const title = search?.trim();
  let where: SQL;
  if (projectId != null) {
    where = title
      ? await reachableFromProject(projectId, userId, headers)
      : projectInitiatives([projectId]);
  } else {
    where = visibleInitiatives(
      workspaceId,
      await initiativeReach(workspaceId, userId, 'read', headers),
    );
  }
  const rows = await db
    .select({ ...optionFields, teamName: team.name, teamSlug: team.slug, teamImage: team.image })
    .from(initiative)
    .leftJoin(team, eq(team.id, initiative.teamId))
    .where(
      and(
        eq(initiative.workspaceId, workspaceId),
        where,
        inArray(initiative.status, OPEN_STATUSES),
        title ? ilike(initiative.title, likePattern(storable(title))) : undefined,
      ),
    )
    .orderBy(desc(lastActivity), desc(initiative.id))
    .limit(title ? SEARCHED_PICKS : SUGGESTED_PICKS);
  return rows.map(({ teamId, teamName, teamSlug, teamImage, ...row }) => ({
    ...row,
    team:
      teamId != null && teamName != null
        ? {
            id: teamId,
            name: teamName,
            ref: teamRef({ id: teamId, slug: teamSlug }),
            image: teamImage,
          }
        : null,
  }));
}

export interface InitiativeSearchHit {
  id: number;
  title: string;
  workspaceId: number;
  teamId: number | null;
}

// Title search over the initiatives the person sees in the workspaces of these projects,
// the 20 most recently updated first. Narrowed to one of the projects, archived ones
// included, it searches that project's list while the project has initiatives on.
export async function searchInitiatives(
  userId: string,
  projectIds: number[],
  query: string,
  narrowedTo?: number,
): Promise<InitiativeSearchHit[]> {
  const term = storable(query.trim());
  if (!term || projectIds.length === 0) return [];
  let scope: SQL | undefined;
  if (narrowedTo != null) {
    const [place] = await db
      .select({
        workspaceId: team.workspaceId,
        enabled: project.initiativesEnabled,
      })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(eq(project.id, narrowedTo));
    if (!place?.enabled) return [];
    if ((await getLimits(place.workspaceId)).blockedFeatures.includes('initiatives')) return [];
    scope = projectInitiatives([narrowedTo]);
  } else {
    const workspaces = await db
      .selectDistinct({ id: team.workspaceId })
      .from(project)
      .innerJoin(team, eq(team.id, project.teamId))
      .where(inArray(project.id, projectIds));
    const seen = await Promise.all(
      workspaces.map(async ({ id }) =>
        visibleInitiatives(id, await initiativeReach(id, userId, 'read')),
      ),
    );
    scope = or(...seen);
  }
  if (!scope) return [];
  return db
    .select({
      id: initiative.id,
      title: initiative.title,
      workspaceId: initiative.workspaceId,
      teamId: initiative.teamId,
    })
    .from(initiative)
    .where(and(scope, ilike(initiative.title, likePattern(term))))
    .orderBy(desc(initiative.updatedAt), desc(initiative.id))
    .limit(20);
}

export interface NewInitiativeInput {
  title: string;
  description?: string;
  status?: string;
  ownerUserId?: string | null;
  priority?: string | null;
  startDate?: string | null;
  targetDate?: string | null;
  labelIds?: number[];
}

// The labels of the projects an initiative takes them from: those of its lead team and those
// holding its issues.
function labelSources(teamId: number | null, initiativeId: number | null): SQL | undefined {
  return or(
    teamId != null
      ? inArray(
          label.projectId,
          db.select({ id: project.id }).from(project).where(eq(project.teamId, teamId)),
        )
      : undefined,
    initiativeId != null
      ? inArray(
          label.projectId,
          db
            .select({ id: issue.projectId })
            .from(issue)
            .where(eq(issue.initiativeId, initiativeId)),
        )
      : undefined,
  );
}

function heldLabels(initiativeId: number | null): SQL | undefined {
  return initiativeId != null
    ? inArray(
        label.id,
        db
          .select({ id: initiativeLabel.labelId })
          .from(initiativeLabel)
          .where(eq(initiativeLabel.initiativeId, initiativeId)),
      )
    : undefined;
}

// The labels an initiative may take, of the projects the person reads issues in, with their
// groups. The labels it has are listed too, so they stay valid after its team or issues change.
export async function initiativeLabelOptions(
  workspaceId: number,
  userId: string,
  place: { teamId: number | null; initiativeId: number | null },
  headers?: Headers,
): Promise<{ labels: LabelOption[]; groups: LabelGroupOption[] }> {
  const readable = await initiativeIssueProjects(workspaceId, userId, headers);
  const sources = labelSources(place.teamId, place.initiativeId);
  const where = or(
    sources && readable.length > 0 ? and(sources, inArray(label.projectId, readable)) : undefined,
    heldLabels(place.initiativeId),
  );
  if (!where) return { labels: [], groups: [] };
  const labels = await db
    .select({
      id: label.id,
      projectId: label.projectId,
      groupId: label.groupId,
      name: label.name,
      color: label.color,
    })
    .from(label)
    .where(where)
    .orderBy(asc(label.name), asc(label.id));
  const groupIds = [
    ...new Set(labels.flatMap((one) => (one.groupId == null ? [] : [one.groupId]))),
  ];
  const groups =
    groupIds.length > 0
      ? await db
          .select({
            id: labelGroup.id,
            projectId: labelGroup.projectId,
            name: labelGroup.name,
            color: labelGroup.color,
          })
          .from(labelGroup)
          .where(inArray(labelGroup.id, groupIds))
          .orderBy(asc(labelGroup.name), asc(labelGroup.id))
      : [];
  return { labels, groups };
}

interface LabelOption {
  id: number;
  projectId: number;
  groupId: number | null;
  name: string;
  color: string;
}

interface LabelGroupOption {
  id: number;
  projectId: number;
  name: string;
  color: string;
}

// An initiative takes the labels of its projects. The labels it has stay valid after its
// team or issues change.
async function assertInitiativeLabels(
  place: { id: number | null; teamId: number | null },
  labelIds?: number[],
): Promise<void> {
  const ids = [...new Set(labelIds ?? [])];
  if (ids.length === 0) return;
  const own = or(labelSources(place.teamId, place.id), heldLabels(place.id));
  const rows = own
    ? await db
        .select({ id: label.id })
        .from(label)
        .where(and(inArray(label.id, ids), own))
    : [];
  if (rows.length !== ids.length) {
    throw new HttpError(400, 'Initiative labels must belong to a project of the initiative');
  }
}

// ISO 'YYYY-MM-DD' strings order correctly as plain strings. One date alone, or
// the two equal, is fine.
function assertDateOrder(startDate?: string | null, targetDate?: string | null) {
  if (startDate && targetDate && targetDate < startDate)
    throw new HttpError(400, 'Target date must not precede the start date');
}

// An initiative's owner is an active person of its workspace. The one it has stays valid.
async function assertInitiativeOwner(
  workspaceId: number,
  ownerUserId: string | null | undefined,
  currentOwnerUserId?: string | null,
): Promise<void> {
  if (!ownerUserId || ownerUserId === currentOwnerUserId) return;
  const [person] = await db
    .select({ active: user.active })
    .from(user)
    .where(eq(user.id, ownerUserId));
  if (person && !person.active) {
    throw new HttpError(400, 'Initiative owner must be an active account');
  }
  if (!person || !(await seesWorkspace(workspaceId, ownerUserId))) {
    throw new HttpError(400, 'Initiative owner must be a person of this workspace');
  }
}

// A lead team is one of the initiative's workspace.
async function assertTeamOfWorkspace(
  workspaceId: number,
  teamId: number | null | undefined,
): Promise<void> {
  if (teamId == null) return;
  const [row] = await db
    .select({ id: team.id })
    .from(team)
    .where(and(eq(team.id, teamId), eq(team.workspaceId, workspaceId)));
  if (!row) throw new HttpError(400, 'The lead team must be a team of this workspace');
}

export interface InitiativePlace {
  workspaceId: number;
  teamId: number | null;
}

export async function createInitiative(
  place: InitiativePlace,
  input: NewInitiativeInput,
  actorUserId?: string | null,
  headers?: Headers,
): Promise<InitiativeRow> {
  await Promise.all([
    assertTeamOfWorkspace(place.workspaceId, place.teamId),
    assertInitiativeOwner(place.workspaceId, input.ownerUserId),
    assertInitiativeLabels({ id: null, teamId: place.teamId }, input.labelIds),
  ]);
  assertDateOrder(input.startDate, input.targetDate);
  const [posRow] = await db
    .select({ pos: sql<number>`COALESCE(MAX(${initiative.position}), 0) + 1000` })
    .from(initiative)
    .where(eq(initiative.workspaceId, place.workspaceId));
  const [row] = await db
    .insert(initiative)
    .values({
      workspaceId: place.workspaceId,
      teamId: place.teamId,
      title: input.title,
      description: input.description ?? '',
      status: input.status ?? 'planned',
      ownerUserId: input.ownerUserId ?? null,
      priority: input.priority ?? null,
      startDate: input.startDate ?? null,
      targetDate: input.targetDate ?? null,
      position: Number(posRow.pos),
    })
    .returning({ id: initiative.id });
  await recordActivity(row.id, [{ action: 'created' }], actorUserId);
  if (input.labelIds?.length) await setInitiativeLabels(row.id, input.labelIds, actorUserId);
  return (await getInitiative(row.id, actorUserId, headers))!;
}

export type InitiativePatch = Partial<NewInitiativeInput> & { teamId?: number | null };

function snapshot(row: typeof initiative.$inferSelect): InitiativeSnapshot {
  return {
    id: row.id,
    teamId: row.teamId,
    title: row.title,
    description: row.description,
    status: row.status,
    ownerUserId: row.ownerUserId,
    priority: row.priority,
    startDate: row.startDate,
    targetDate: row.targetDate,
  };
}

// Addressed by its own id (the route's guard already checked access). Returns null if
// the initiative does not exist, which the route maps to a 404.
export async function updateInitiative(
  id: number,
  patch: InitiativePatch,
  actorUserId?: string | null,
  headers?: Headers,
): Promise<InitiativeRow | null> {
  const [before] = await db.select().from(initiative).where(eq(initiative.id, id));
  if (!before) return null;
  await Promise.all([
    assertTeamOfWorkspace(before.workspaceId, patch.teamId),
    assertInitiativeOwner(before.workspaceId, patch.ownerUserId, before.ownerUserId),
    assertInitiativeLabels(
      { id, teamId: patch.teamId !== undefined ? patch.teamId : before.teamId },
      patch.labelIds,
    ),
  ]);
  // Each date is checked against the effective other one: a patch sets one date
  // and leaves the stored value of the other in force.
  assertDateOrder(
    patch.startDate !== undefined ? patch.startDate : before.startDate,
    patch.targetDate !== undefined ? patch.targetDate : before.targetDate,
  );

  const set: Partial<typeof initiative.$inferInsert> = {};
  if (patch.title !== undefined) set.title = patch.title;
  if (patch.description !== undefined) set.description = patch.description;
  if (patch.status !== undefined) set.status = patch.status;
  if (patch.ownerUserId !== undefined) set.ownerUserId = patch.ownerUserId;
  if (patch.priority !== undefined) set.priority = patch.priority;
  if (patch.startDate !== undefined) set.startDate = patch.startDate;
  if (patch.targetDate !== undefined) set.targetDate = patch.targetDate;
  if (patch.teamId !== undefined) set.teamId = patch.teamId;

  if (Object.keys(set).length > 0) {
    set.updatedAt = sql`now()` as unknown as Date;
    const [after] = await db.update(initiative).set(set).where(eq(initiative.id, id)).returning();
    await logInitiativeUpdate(snapshot(before), snapshot(after), actorUserId);
  }
  if (patch.labelIds !== undefined) await setInitiativeLabels(id, patch.labelIds, actorUserId);
  return getInitiative(id, actorUserId, headers);
}

// Linked issues keep existing (issue.initiative_id is set null by the FK); the
// initiative's own activity rows and label links cascade.
export async function deleteInitiative(id: number): Promise<void> {
  await db.delete(initiative).where(eq(initiative.id, id));
}

// Replaces the initiative's full label set (not an add/remove diff) and logs the
// added/removed labels to the activity feed. The read and the write hold a lock on the
// initiative row, so two label writes run one after the other, and a failed insert keeps
// the old set.
async function setInitiativeLabels(
  initiativeId: number,
  labelIds: number[],
  actorUserId?: string | null,
): Promise<void> {
  const next = [...new Set(labelIds)];
  const before = await db.transaction(async (tx) => {
    await tx
      .select({ id: initiative.id })
      .from(initiative)
      .where(eq(initiative.id, initiativeId))
      .for('no key update');
    const beforeRows = await tx
      .select({ labelId: initiativeLabel.labelId })
      .from(initiativeLabel)
      .where(eq(initiativeLabel.initiativeId, initiativeId));
    // Locked before the old rows, in the order a label delete takes them, so a delete of one
    // of these labels that started first is waited for here instead of deadlocking.
    if (next.length)
      await tx
        .select({ id: label.id })
        .from(label)
        .where(inArray(label.id, next))
        .orderBy(label.id)
        .for('key share');
    await tx.delete(initiativeLabel).where(eq(initiativeLabel.initiativeId, initiativeId));
    if (next.length) {
      await tx
        .insert(initiativeLabel)
        .values(next.map((labelId) => ({ initiativeId, labelId })))
        .onConflictDoNothing();
    }
    return beforeRows.map((r) => r.labelId);
  });

  const added = next.filter((x) => !before.includes(x));
  const removed = before.filter((x) => !next.includes(x));
  if (added.length === 0 && removed.length === 0) return;

  await db
    .update(initiative)
    .set({ updatedAt: sql`now()` })
    .where(eq(initiative.id, initiativeId));

  const names = new Map(
    (
      await db
        .select({ id: label.id, name: label.name })
        .from(label)
        .where(inArray(label.id, [...added, ...removed]))
    ).map((row) => [row.id, row.name]),
  );
  const events = [];
  for (const labelId of added)
    events.push({ action: 'label_add', to: rowSide(names.get(labelId), labelId) });
  for (const labelId of removed)
    events.push({ action: 'label_remove', from: rowSide(names.get(labelId), labelId) });
  await recordActivity(initiativeId, events, actorUserId);
}
