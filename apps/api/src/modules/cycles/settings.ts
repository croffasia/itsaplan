import { isDeepStrictEqual } from 'node:util';
import {
  appSetting,
  cycle,
  db,
  project,
  projectColumn,
  projectSetting,
  team,
  type DbExecutor,
} from '@repo/db';
import { and, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { t } from 'elysia';
import { HttpError } from '#shared/lib';
import type { CycleOwner } from './service';

const id = t.Integer({ minimum: 1, maximum: 2147483647 });
export const cycleSettings = t.Object({
  parallel: t.Boolean(),
  defaultCycleId: t.Nullable(id),
  rollover: t.Union([t.Literal('all'), t.Literal('none'), t.Literal('selected')]),
  columnIds: t.Array(id, { uniqueItems: true, maxItems: 500 }),
  states: t.Array(t.Union([t.Literal('backlog'), t.Literal('unstarted'), t.Literal('started')]), {
    uniqueItems: true,
    maxItems: 3,
  }),
});
export const cycleSettingsInput = t.Object({
  ...cycleSettings.properties,
  expected: t.Optional(cycleSettings),
});
export type CycleSettings = typeof cycleSettings.static;

const defaults: CycleSettings = {
  parallel: false,
  defaultCycleId: null,
  rollover: 'all',
  columnIds: [],
  states: [],
};
export const projectCycleKey = 'cycle_planning';
export const teamCycleKey = (teamId: number) => `team.${teamId}.cycle_planning`;

export async function lockCycleOwner(owner: CycleOwner, exec: DbExecutor, noWait = false) {
  const wait = noWait ? { noWait: true as const } : {};
  if ('teamId' in owner) {
    const [row] = await exec
      .select({ teamCycles: team.teamCycles })
      .from(team)
      .where(eq(team.id, owner.teamId))
      .for('no key update', wait);
    if (!row) throw new HttpError(404, 'Team not found');
    return row;
  }
  const [row] = await exec
    .select({ teamCycles: team.teamCycles, teamId: team.id })
    .from(team)
    .innerJoin(project, eq(project.teamId, team.id))
    .where(eq(project.id, owner.projectId))
    .for('share', { of: team, ...wait });
  if (!row) throw new HttpError(404, 'Project not found');
  const [locked] = await exec
    .select({ id: project.id })
    .from(project)
    .where(and(eq(project.id, owner.projectId), eq(project.teamId, row.teamId)))
    .for('no key update', wait);
  if (!locked) throw new HttpError(409, 'The project changed teams');
  return row;
}

export async function readCycleSettings(
  owner: CycleOwner,
  exec: DbExecutor = db,
): Promise<CycleSettings> {
  const [row] =
    'teamId' in owner
      ? await exec
          .select({ value: appSetting.value })
          .from(appSetting)
          .where(eq(appSetting.key, teamCycleKey(owner.teamId)))
      : await exec
          .select({ value: projectSetting.value })
          .from(projectSetting)
          .where(
            and(
              eq(projectSetting.key, projectCycleKey),
              eq(projectSetting.projectId, owner.projectId),
            ),
          );
  return row ? (row.value as CycleSettings) : defaults;
}

export async function saveCycleSettings(
  owner: CycleOwner,
  { expected, ...settings }: typeof cycleSettingsInput.static,
) {
  const { parallel, defaultCycleId, rollover, columnIds, states } = settings;
  const isTeam = 'teamId' in owner;
  const selected = isTeam ? states : columnIds;
  const hasSelection = selected.length > 0;
  if (
    (rollover === 'selected') !== hasSelection ||
    columnIds.length + states.length !== selected.length
  )
    throw new HttpError(400, 'Choose open statuses only for selective rollover');
  if (!parallel && defaultCycleId != null)
    throw new HttpError(400, 'A default cycle requires parallel cycles');
  return db.transaction(async (tx) => {
    const { teamCycles } = await lockCycleOwner(owner, tx);
    if (teamCycles !== isTeam) throw new HttpError(409, 'The cycle mode changed');
    if (expected && !isDeepStrictEqual(expected, await readCycleSettings(owner, tx)))
      throw new HttpError(409, 'Cycle settings changed. Reopen the settings and try again.');
    if ('projectId' in owner && columnIds.length) {
      const columns = await tx
        .select({ id: projectColumn.id })
        .from(projectColumn)
        .where(
          and(
            eq(projectColumn.projectId, owner.projectId),
            inArray(projectColumn.id, columnIds),
            notInArray(projectColumn.stateType, ['completed', 'canceled']),
          ),
        )
        .for('share');
      if (columns.length !== columnIds.length)
        throw new HttpError(400, 'Choose open columns in this project');
    }
    const of =
      'teamId' in owner ? eq(cycle.teamId, owner.teamId) : eq(cycle.projectId, owner.projectId);
    const unfinished = and(of, isNull(cycle.completedAt), sql`${cycle.endDate} >= ${today}`);
    if (defaultCycleId != null) {
      const [active] = await tx
        .select({ id: cycle.id })
        .from(cycle)
        .where(and(unfinished, eq(cycle.id, defaultCycleId), sql`${cycle.startDate} <= ${today}`));
      if (!active) throw new HttpError(400, 'Choose an active cycle of this owner');
    }
    if (!parallel) {
      const dates = await tx
        .select({ start: cycle.startDate, end: cycle.endDate })
        .from(cycle)
        .where(unfinished)
        .orderBy(cycle.startDate);
      if (dates.some((range, i) => i > 0 && range.start <= dates[i - 1]!.end))
        throw new HttpError(409, 'Resolve overlapping cycles before turning off parallel cycles');
    }
    const set = { value: settings, updatedAt: new Date() };
    if ('teamId' in owner) {
      await tx
        .insert(appSetting)
        .values({ key: teamCycleKey(owner.teamId), ...set })
        .onConflictDoUpdate({ target: appSetting.key, set });
    } else {
      await tx
        .insert(projectSetting)
        .values({ projectId: owner.projectId, key: projectCycleKey, ...set })
        .onConflictDoUpdate({ target: [projectSetting.projectId, projectSetting.key], set });
    }
    // Board snapshots also carry the current cycle used by saved views.
    if ('teamId' in owner) {
      await tx.execute(
        sql`select bump_rev('board:' || id, id) from project where team_id = ${owner.teamId} order by id`,
      );
    } else {
      await tx.execute(sql`select bump_rev(${'board:' + owner.projectId}, ${owner.projectId})`);
    }
    return settings;
  });
}

// The team owns one policy even when its projects have different columns.
const planning = sql`case when ${cycle.projectId} is not null then
  (select value from project_setting where project_id = ${cycle.projectId} and key = ${projectCycleKey})
  else (select value from app_setting where key = 'team.' || ${cycle.teamId} || '.cycle_planning') end`;
export const parallelCycles = sql<boolean>`coalesce((${planning} ->> 'parallel')::boolean, false)`;

// Keep every running cycle active. Only the chosen one matches a relative current-cycle
// filter. An expired preference falls back to the latest start, as rollover does.
const today = sql`(now() at time zone 'utc')::date`;
export const currentCycle = sql<boolean | null>`case
  when ${cycle.completedAt} is null and ${today} between ${cycle.startDate} and ${cycle.endDate}
  then case when ${parallelCycles} then ${cycle.id} = (
    select c.id from cycle c
     where (c.project_id = ${cycle.projectId} or c.team_id = ${cycle.teamId})
       and c.completed_at is null and ${today} between c.start_date and c.end_date
     order by (c.id = (${planning} ->> 'defaultCycleId')::integer) desc nulls last,
       c.start_date desc, c.id desc limit 1
  ) end end`;
