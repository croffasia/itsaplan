import { db, cycle, issue, project, projectColumn, team, type DbExecutor } from '@repo/db';
import { and, asc, desc, eq, gt, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { HttpError, iso } from '#shared/lib';
import { projectRefSql, teamRef } from '#modules/teams/ref';
import { lockCycleOwner, readCycleSettings, parallelCycles, currentCycle } from './settings';

// Data access for cycles: a time-boxed period of work (a sprint) of one project, or of a
// team that runs team cycles, which take issues of any of its projects. Issues link to a
// cycle through issue.cycle_id. The status is not stored: it is derived from the dates
// and from completed_at, set when a cycle is finished ahead of its dates. Progress is
// derived from the linked issues' state types.

export type CycleStatus = 'upcoming' | 'active' | 'completed';

export type CycleOwner = { projectId: number } | { teamId: number };

// A cycle row's owner columns: exactly one of the two is set.
export type OwnerRef = { projectId: number | null; teamId: number | null };

export const ownedBy = (owner: CycleOwner): SQL =>
  'teamId' in owner ? eq(cycle.teamId, owner.teamId) : eq(cycle.projectId, owner.projectId);

// The cycles a project's issues plan into: its own and its team's. Only one of the two
// kinds is unfinished at a time, as switching the team's mode closes the other
// (team-mode.ts), so the finished ones of both are the project's history.
export const ofProject = (p: { id: number; teamId: number }): SQL =>
  or(eq(cycle.projectId, p.id), eq(cycle.teamId, p.teamId))!;

export const ownerOf = (row: OwnerRef): CycleOwner =>
  row.teamId != null ? { teamId: row.teamId } : { projectId: row.projectId! };

export interface CycleProgress {
  completed: number;
  canceled: number;
  total: number;
  // Issues of the projects the reader does not see, left out of the other counts.
  hidden: number;
}

export interface CycleRow {
  parallel?: boolean;
  current?: boolean;
  id: number;
  // One of the two is set: the project, or the team of a team cycle.
  projectId: number | null;
  teamId: number | null;
  name: string;
  goal: string;
  startDate: string;
  endDate: string;
  // When the cycle was finished ahead of its planned end date, or null.
  completedAt: string | null;
  status: CycleStatus;
  createdAt: string;
  updatedAt: string;
  progress: CycleProgress;
}

// Compared in UTC against the date columns, so a cycle turns active and completed on
// its own boundary days regardless of the reader's zone. A cycle finished early is
// completed from the moment it was finished, whatever its dates say.
export function cycleStatus(
  startDate: string,
  endDate: string,
  completedAt: Date | null,
): CycleStatus {
  if (completedAt) return 'completed';
  const today = new Date().toISOString().slice(0, 10);
  if (today < startDate) return 'upcoming';
  if (today > endDate) return 'completed';
  return 'active';
}

function toCycle(row: typeof cycle.$inferSelect, progress: CycleProgress): CycleRow {
  return {
    id: row.id,
    projectId: row.projectId,
    teamId: row.teamId,
    name: row.name,
    goal: row.goal,
    startDate: row.startDate,
    endDate: row.endDate,
    completedAt: row.completedAt ? iso(row.completedAt) : null,
    status: cycleStatus(row.startDate, row.endDate, row.completedAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    progress,
  };
}

// Cycles with their issue counts in one query: the issues hang off each cycle
// through left joins, so a cycle with none stays in the result with zero counts.
// total counts the joined issues, not the rows — `count(*)` would read that empty
// join row as one issue. `counted` keeps the counts to the issues of those projects, so
// a team cycle shows each reader the progress of the projects they read; null counts
// every one.
function selectCycles(where: SQL | undefined, counted: number[] | null, exec: DbExecutor = db) {
  const seen = counted == null ? sql`true` : inArray(issue.projectId, counted);
  // An archived issue left unfinished is off the board and is not carried over, so it is
  // not work the cycle still has to do; a finished one still counts.
  const held = sql`(${issue.archivedAt} is null or ${projectColumn.stateType} in ('completed', 'canceled'))`;
  return exec
    .select({
      row: cycle,
      parallel: parallelCycles,
      current: currentCycle,
      total: sql<number>`count(${issue.id}) filter (where ${held} and ${seen})`,
      completed: sql<number>`count(*) filter (where ${projectColumn.stateType} = 'completed' and ${seen})`,
      canceled: sql<number>`count(*) filter (where ${projectColumn.stateType} = 'canceled' and ${seen})`,
      hidden: sql<number>`count(${issue.id}) filter (where ${held} and not ${seen})`,
    })
    .from(cycle)
    .leftJoin(issue, eq(issue.cycleId, cycle.id))
    .leftJoin(projectColumn, eq(projectColumn.id, issue.columnId))
    .where(where)
    .groupBy(cycle.id);
}

type CycleAggregate = Awaited<ReturnType<typeof selectCycles>>[number];

function mapCycle(r: CycleAggregate): CycleRow {
  const result = toCycle(r.row, {
    total: Number(r.total),
    completed: Number(r.completed),
    canceled: Number(r.canceled),
    hidden: Number(r.hidden),
  });
  if (r.parallel) result.parallel = true;
  if (r.current != null) result.current = r.current;
  return result;
}

// Today in UTC, the same boundary cycleStatus compares against.
export const TODAY = sql`(now() at time zone 'utc')::date`;

const NOW = sql`now()` as unknown as Date;

// The last day a cycle blocks another one from starting. A cycle finished early gave
// up the rest of its planned range, and it shares the day it was finished with
// whatever starts next — which is what "start the next cycle today" does — so it
// blocks only up to the day before that.
const OCCUPIED_UNTIL = sql`coalesce((${cycle.completedAt} at time zone 'utc')::date - 1, ${cycle.endDate})`;

// A cycle has finished when it was finished early or when its planned end date has
// passed. The planned list and the archive split on exactly this.
export const FINISHED = sql`(${cycle.completedAt} is not null or ${cycle.endDate} < ${TODAY})`;

// Every cycle of `of` (ofProject or ownedBy), oldest first, so the list reads as a timeline.
export async function listCycles(of: SQL, counted: number[] | null): Promise<CycleRow[]> {
  const rows = await selectCycles(of, counted).orderBy(asc(cycle.startDate), asc(cycle.id));
  return rows.map(mapCycle);
}

// The cycles that have not finished yet — active and upcoming — oldest first. This
// is what the cycles page opens with: it stays the same size as a project ages,
// while the finished ones only accumulate and are paged separately.
export async function listPlannedCycles(of: SQL, counted: number[] | null): Promise<CycleRow[]> {
  const rows = await selectCycles(and(of, sql`not ${FINISHED}`), counted).orderBy(
    asc(cycle.startDate),
    asc(cycle.id),
  );
  return rows.map(mapCycle);
}

// The cycles each project plans into that have not finished (ofProject), by project.
// Their progress counts every issue.
export async function plannedCyclesByProject(
  projects: { id: number; teamId: number }[],
): Promise<Map<number, CycleRow[]>> {
  if (projects.length === 0) return new Map();
  const rows = await selectCycles(
    and(
      or(
        inArray(
          cycle.projectId,
          projects.map((p) => p.id),
        ),
        inArray(cycle.teamId, [...new Set(projects.map((p) => p.teamId))]),
      ),
      sql`not ${FINISHED}`,
    ),
    null,
  ).orderBy(asc(cycle.startDate), asc(cycle.id));
  const cycles = rows.map(mapCycle);
  return new Map(
    projects.map((p) => [
      p.id,
      cycles.filter((c) => c.projectId === p.id || c.teamId === p.teamId),
    ]),
  );
}

// What a person reaches of the cycles across projects: the projects whose own cycles they
// read, the teams whose team cycles they read, and the projects whose issues count in the
// progress they see. access.ts reads it from their roles.
export interface CycleReach {
  projects: number[];
  teams: number[];
  counted: number[];
  // Those of `counted` whose issues they also read by name, for what counts per assignee.
  named: number[];
}

// A cycle with its owner named. A project's names its project; a team cycle names none.
export interface OwnedCycleRow extends CycleRow {
  teamName: string;
  teamRef: string;
  projectRef: string | null;
  projectKey: string | null;
  projectName: string | null;
}

export interface CycleWindow {
  limit: number;
  offset: number;
}

export const reachedBy = (reach: Pick<CycleReach, 'projects' | 'teams'>): SQL =>
  or(inArray(cycle.projectId, reach.projects), inArray(cycle.teamId, reach.teams))!;

export type CycleOwnerName = Pick<
  OwnedCycleRow,
  'teamName' | 'teamRef' | 'projectRef' | 'projectKey' | 'projectName'
>;

// Names the owners of `rows`: a project cycle's project and its team, a team cycle's team.
export async function ownerNames(rows: OwnerRef[]): Promise<(row: OwnerRef) => CycleOwnerName> {
  const projectIds = [...new Set(rows.flatMap((r) => (r.projectId ? [r.projectId] : [])))];
  const teamIds = [...new Set(rows.flatMap((r) => (r.teamId ? [r.teamId] : [])))];
  const [projects, teams] = await Promise.all([
    projectIds.length
      ? db
          .select({
            id: project.id,
            ref: projectRefSql,
            key: project.key,
            name: project.name,
            teamId: team.id,
            teamSlug: team.slug,
            teamName: team.name,
          })
          .from(project)
          .innerJoin(team, eq(team.id, project.teamId))
          .where(inArray(project.id, projectIds))
      : [],
    teamIds.length
      ? db
          .select({ id: team.id, slug: team.slug, name: team.name })
          .from(team)
          .where(inArray(team.id, teamIds))
      : [],
  ]);
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  return (row) => {
    const p = row.projectId != null ? projectById.get(row.projectId) : undefined;
    const t = row.teamId != null ? teamById.get(row.teamId) : undefined;
    const owner = p ? { id: p.teamId, slug: p.teamSlug, name: p.teamName } : t!;
    return {
      teamName: owner.name,
      teamRef: teamRef(owner),
      projectRef: p?.ref ?? null,
      projectKey: p?.key ?? null,
      projectName: p?.name ?? null,
    };
  };
}

async function named(rows: CycleAggregate[]): Promise<OwnedCycleRow[]> {
  const nameOf = await ownerNames(rows.map((r) => r.row));
  return rows.map((r) => ({ ...mapCycle(r), ...nameOf(r.row) }));
}

// The cycles a reach covers, oldest first, each with its owner. planned keeps the ones
// that have not finished.
export async function listReachedCycles(
  reach: CycleReach,
  planned: boolean,
): Promise<OwnedCycleRow[]> {
  const rows = await selectCycles(
    and(reachedBy(reach), planned ? sql`not ${FINISHED}` : undefined),
    reach.counted,
  ).orderBy(asc(cycle.startDate), asc(cycle.id));
  return named(rows);
}

// The cycles of `of` (ofProject, ownedBy or reachedBy) running today, soonest end first,
// each with its owner.
export async function listActiveCycles(of: SQL, counted: number[]): Promise<OwnedCycleRow[]> {
  const rows = await selectCycles(
    and(of, sql`not ${FINISHED} and ${cycle.startDate} <= ${TODAY}`),
    counted,
  ).orderBy(asc(cycle.endDate), asc(cycle.id));
  return named(rows);
}

export interface CyclePage<T = CycleRow> {
  items: T[];
  total: number;
}

async function completedPage(of: SQL, counted: number[] | null, window: CycleWindow) {
  const where = and(of, FINISHED);
  const rows = await selectCycles(where, counted)
    .orderBy(desc(cycle.startDate), desc(cycle.id))
    .limit(window.limit)
    .offset(window.offset);
  // Counted separately, not as a window over the page: a page past the end holds no
  // row to carry the count, and the archive still has to say how many there are.
  const [found] = await db
    .select({ total: sql<number>`count(*)` })
    .from(cycle)
    .where(where);
  return { rows, total: Number(found?.total ?? 0) };
}

// One page of the finished cycles of `of`, newest first — the archive, read back from the
// most recent. `total` counts all of them, not just the page.
export async function listCompletedCycles(
  of: SQL,
  counted: number[] | null,
  window: CycleWindow,
): Promise<CyclePage> {
  const { rows, total } = await completedPage(of, counted, window);
  return { items: rows.map(mapCycle), total };
}

// One page of the finished cycles a reach covers, newest first, each with its owner.
export async function listReachedCompletedCycles(
  reach: CycleReach,
  window: CycleWindow,
): Promise<CyclePage<OwnedCycleRow>> {
  const { rows, total } = await completedPage(reachedBy(reach), reach.counted, window);
  return { items: await named(rows), total };
}

export interface CycleGroup<T = CycleRow> {
  key: CycleStatus;
  items: T[];
  total: number;
}

// The rows a groups read returns: in each group those ranked after `offset`, up to `limit`.
// `key` reads one group alone, to load more of it.
export interface CycleGroupWindow extends CycleWindow {
  key?: CycleStatus;
}

// cycleStatus in SQL, so a list can group by it.
const STATUS = sql<CycleStatus>`case when ${FINISHED} then 'completed' when ${cycle.startDate} > ${TODAY} then 'upcoming' else 'active' end`;

const STATUS_KEYS: CycleStatus[] = ['active', 'upcoming', 'completed'];

// Each status in the order it is read: the running cycles by the one that ends first, the
// upcoming ones by the one that starts first, the finished ones from the latest. Within one
// status the other cases are null on every row, so they do not reorder it.
const ROW_ORDER = sql`case ${STATUS} when 'active' then ${cycle.endDate} when 'upcoming' then ${cycle.startDate} end asc,
  case when ${STATUS} = 'completed' then ${cycle.startDate} end desc,
  case when ${STATUS} = 'completed' then ${cycle.id} end desc, ${cycle.id}`;

// The cycles of `of` in status groups, in one ranked read, then their counts for the rows
// returned.
async function readCycleGroups(
  of: SQL,
  counted: number[] | null,
  window: CycleGroupWindow,
): Promise<CycleGroup<CycleAggregate>[]> {
  const ranked = db
    .select({
      id: sql<number>`${cycle.id}`.as('ranked_id'),
      key: sql<CycleStatus>`${STATUS}`.as('group_key'),
      rank: sql<number>`row_number() over (partition by ${STATUS} order by ${ROW_ORDER})`.as(
        'row_rank',
      ),
      total: sql<number>`count(*) over (partition by ${STATUS})`.mapWith(Number).as('group_total'),
    })
    .from(cycle)
    .where(of)
    .as('ranked');
  const page = await db
    .select({ id: ranked.id, key: ranked.key, total: ranked.total })
    .from(ranked)
    .where(
      and(
        gt(ranked.rank, window.offset),
        lte(ranked.rank, window.offset + window.limit),
        window.key != null ? eq(ranked.key, window.key) : undefined,
      ),
    )
    .orderBy(ranked.rank);
  const rows = page.length
    ? await selectCycles(
        inArray(
          cycle.id,
          page.map((r) => r.id),
        ),
        counted,
      )
    : [];
  const byId = new Map(rows.map((r) => [r.row.id, r]));
  const groups = new Map<CycleStatus, CycleGroup<CycleAggregate>>();
  for (const { id, key, total } of page) {
    let group = groups.get(key);
    if (!group) {
      group = { key, items: [], total };
      groups.set(key, group);
    }
    group.items.push(byId.get(id)!);
  }
  // A list has its three groups, empty or not; a read of one group returns it only while it
  // has rows.
  if (window.key != null) return [...groups.values()];
  return STATUS_KEYS.map((key) => groups.get(key) ?? { key, items: [], total: 0 });
}

// The cycles of `of` (ofProject or ownedBy) in status groups, each with how many it holds.
export async function listCycleGroups(
  of: SQL,
  counted: number[] | null,
  window: CycleGroupWindow,
): Promise<CycleGroup[]> {
  const groups = await readCycleGroups(of, counted, window);
  return groups.map((group) => ({ ...group, items: group.items.map(mapCycle) }));
}

// The cycles a reach covers in status groups, each cycle with its owner.
export async function listReachedCycleGroups(
  reach: CycleReach,
  window: CycleGroupWindow,
): Promise<CycleGroup<OwnedCycleRow>[]> {
  const groups = await readCycleGroups(reachedBy(reach), reach.counted, window);
  const owned = new Map(
    (await named(groups.flatMap((group) => group.items))).map((c) => [c.id, c]),
  );
  return groups.map((group) => ({
    ...group,
    items: group.items.map((r) => owned.get(r.row.id)!),
  }));
}

export async function getCycle(id: number, counted: number[] | null): Promise<CycleRow | null> {
  const [row] = await selectCycles(eq(cycle.id, id), counted);
  return row ? mapCycle(row) : null;
}

export interface CycleRef extends OwnerRef {
  status: CycleStatus;
}

// The owner of a cycle and the state its dates put it in, or null if it does not
// exist. What the checks on a cycle referenced by its own id read.
export async function getCycleRef(id: number): Promise<CycleRef | null> {
  const rows = await db
    .select({
      projectId: cycle.projectId,
      teamId: cycle.teamId,
      startDate: cycle.startDate,
      endDate: cycle.endDate,
      completedAt: cycle.completedAt,
    })
    .from(cycle)
    .where(eq(cycle.id, id));
  const row = rows[0];
  return row
    ? {
        projectId: row.projectId,
        teamId: row.teamId,
        status: cycleStatus(row.startDate, row.endDate, row.completedAt),
      }
    : null;
}

async function assertRange(
  exec: DbExecutor,
  owner: CycleOwner,
  startDate: string,
  endDate: string,
  parallel: boolean,
  before?: typeof cycle.$inferSelect,
): Promise<void> {
  if (endDate < startDate) throw new HttpError(400, 'Cycle end date must not precede its start');
  if (parallel) return;
  const conds = [
    ownedBy(owner),
    sql`${cycle.startDate} <= ${endDate} and ${OCCUPIED_UNTIL} >= ${startDate}`,
  ];
  if (before) {
    conds.push(ne(cycle.id, before.id));
    // Keeping the start cannot add an overlap with a finished parallel cycle.
    if (before.startDate === startDate) conds.push(sql`not ${FINISHED}`);
  }
  const rows = await exec
    .select({ id: cycle.id })
    .from(cycle)
    .where(and(...conds))
    .limit(1);
  if (rows.length > 0) throw new HttpError(400, 'Cycle dates overlap another cycle');
}

export interface NewCycleInput {
  name: string;
  goal?: string;
  startDate: string;
  endDate: string;
}

export async function createCycle(
  owner: CycleOwner,
  input: NewCycleInput,
  exec?: DbExecutor,
): Promise<CycleRow> {
  if (!exec) return db.transaction((tx) => createCycle(owner, input, tx));
  const { teamCycles } = await lockCycleOwner(owner, exec);
  if ('teamId' in owner && !teamCycles)
    throw new HttpError(409, 'The team plans in cycles of each project');
  if ('projectId' in owner && teamCycles)
    throw new HttpError(409, "The project plans in its team's cycles: create a team cycle");
  const { parallel } = await readCycleSettings(owner, exec);
  await assertRange(exec, owner, input.startDate, input.endDate, parallel);
  const [row] = await exec
    .insert(cycle)
    .values({
      ...owner,
      name: input.name,
      goal: input.goal ?? '',
      startDate: input.startDate,
      endDate: input.endDate,
    })
    .returning();
  // Determining the current cycle needs the inserted row to be visible.
  if (parallel) {
    const [created] = await selectCycles(eq(cycle.id, row.id), null, exec);
    return mapCycle(created!);
  }
  return toCycle(row, { completed: 0, canceled: 0, total: 0, hidden: 0 });
}

export interface CyclePatch {
  name?: string;
  goal?: string;
  startDate?: string;
  endDate?: string;
}

// How far a cycle's dates may still move, by the state its dates put it in: an
// upcoming one is planning material and moves freely, a running one may only be cut
// short or extended, and a finished one is a record of what happened. The name and
// the goal stay editable throughout — they describe the work, not when it ran.
function assertDatesMovable(status: CycleStatus, movesStart: boolean, movesEnd: boolean): void {
  if (status === 'completed' && (movesStart || movesEnd))
    throw new HttpError(400, 'A completed cycle keeps its dates');
  if (status === 'active' && movesStart)
    throw new HttpError(400, 'A running cycle keeps its start date');
}

// Take the same owner lock as creation and settings before checking the dates.
// Read the cycle again after waiting, since a mode switch can finish or delete it.
async function changeCycle(
  id: number,
  counted: number[] | null,
  change: (tx: DbExecutor, row: typeof cycle.$inferSelect) => Promise<number>,
): Promise<CycleRow | null> {
  const result = await db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ projectId: cycle.projectId, teamId: cycle.teamId })
      .from(cycle)
      .where(eq(cycle.id, id));
    if (!owner) return null;
    await lockCycleOwner(ownerOf(owner), tx);
    const [row] = await tx.select().from(cycle).where(eq(cycle.id, id)).for('no key update');
    return row ? change(tx, row) : null;
  });
  return result == null ? null : getCycle(result, counted);
}

export function updateCycle(
  id: number,
  patch: CyclePatch,
  counted: number[] | null,
): Promise<CycleRow | null> {
  return changeCycle(id, counted, async (tx, before) => {
    const movesStart = patch.startDate !== undefined && patch.startDate !== before.startDate;
    const movesEnd = patch.endDate !== undefined && patch.endDate !== before.endDate;
    assertDatesMovable(
      cycleStatus(before.startDate, before.endDate, before.completedAt),
      movesStart,
      movesEnd,
    );
    if (movesStart || movesEnd) {
      const owner = ownerOf(before);
      const { parallel } = await readCycleSettings(owner, tx);
      await assertRange(
        tx,
        owner,
        patch.startDate ?? before.startDate,
        patch.endDate ?? before.endDate,
        parallel,
        before,
      );
    }

    const set: Partial<typeof cycle.$inferInsert> = {};
    if (patch.name !== undefined) set.name = patch.name;
    if (patch.goal !== undefined) set.goal = patch.goal;
    if (patch.startDate !== undefined) set.startDate = patch.startDate;
    if (patch.endDate !== undefined) set.endDate = patch.endDate;
    if (Object.keys(set).length > 0) {
      set.updatedAt = NOW;
      await tx.update(cycle).set(set).where(eq(cycle.id, id));
    }
    return id;
  });
}

// Linked issues keep existing (issue.cycle_id is set null by the FK).
export async function deleteCycle(id: number): Promise<void> {
  await db.delete(cycle).where(eq(cycle.id, id));
}

async function markFinished(tx: DbExecutor, row: typeof cycle.$inferSelect): Promise<void> {
  if (cycleStatus(row.startDate, row.endDate, row.completedAt) !== 'active')
    throw new HttpError(400, 'Only a running cycle can be finished');
  await tx.update(cycle).set({ completedAt: NOW, updatedAt: NOW }).where(eq(cycle.id, row.id));
}

export function finishCycle(id: number, counted: number[] | null): Promise<CycleRow | null> {
  return changeCycle(id, counted, async (tx, running) => {
    await markFinished(tx, running);
    return id;
  });
}

// Finish just the selected cycle. The caller transfers its issues after the commit.
export function startNextCycle(id: number, counted: number[] | null): Promise<CycleRow | null> {
  return changeCycle(id, counted, async (tx, running) => {
    await markFinished(tx, running);
    const [next] = await tx
      .select({ id: cycle.id })
      .from(cycle)
      .where(
        and(
          ownedBy(ownerOf(running)),
          isNull(cycle.completedAt),
          sql`${cycle.startDate} > ${TODAY}`,
        ),
      )
      .orderBy(asc(cycle.startDate), asc(cycle.id))
      .limit(1)
      .for('no key update');
    if (!next) throw new HttpError(400, 'There is no upcoming cycle to start');
    await tx
      .update(cycle)
      .set({ startDate: TODAY as unknown as string, updatedAt: NOW })
      .where(eq(cycle.id, next.id));
    return next.id;
  });
}
