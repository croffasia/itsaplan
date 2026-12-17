import {
  db,
  homeDashboard,
  homeDashboardProject,
  homeDashboardTeam,
  type DbExecutor,
} from '@repo/db';
import { and, asc, eq, sql, type SQL } from 'drizzle-orm';
import { readableProjectIds } from '#shared/access';
import { iso } from '#shared/lib';
import { shownSources, visibleTo, type SourceHolder, type Sources } from '#modules/boards/sources';

const DASHBOARD: SourceHolder = {
  id: homeDashboard.id,
  workspaceId: homeDashboard.workspaceId,
  isPrivate: homeDashboard.isPrivate,
  ownerUserId: homeDashboard.ownerUserId,
  teams: {
    table: homeDashboardTeam,
    holderId: homeDashboardTeam.dashboardId,
    teamId: homeDashboardTeam.teamId,
  },
  projects: {
    table: homeDashboardProject,
    holderId: homeDashboardProject.dashboardId,
    projectId: homeDashboardProject.projectId,
  },
};

export interface HomeDashboardRow extends Sources {
  id: number;
  workspaceId: number;
  name: string;
  layout: unknown;
  isPrivate: boolean;
  createdAt: string;
}

async function selectDashboards(
  userId: string,
  where?: SQL,
  visibleOnly = true,
): Promise<HomeDashboardRow[]> {
  const readable = await readableProjectIds(userId, [['dashboards', 'read']]);
  const rows = await db
    .select()
    .from(homeDashboard)
    .where(and(visibleOnly ? await visibleTo(DASHBOARD, userId, readable) : undefined, where))
    .orderBy(
      asc(homeDashboard.workspaceId),
      asc(homeDashboard.isPrivate),
      asc(homeDashboard.position),
      asc(homeDashboard.id),
    );
  const sources = await shownSources(DASHBOARD, rows, userId, readable);
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    layout: row.layout,
    isPrivate: row.isPrivate,
    ...sources.get(row.id)!,
    createdAt: iso(row.createdAt),
  }));
}

export function listHomeDashboards(userId: string): Promise<HomeDashboardRow[]> {
  return selectDashboards(userId);
}

// Someone else's private dashboard, or a shared one the caller reads no project of, is
// reported as missing, so its id reveals nothing.
export async function getHomeDashboard(
  id: number,
  userId: string,
): Promise<HomeDashboardRow | null> {
  return (await selectDashboards(userId, eq(homeDashboard.id, id)))[0] ?? null;
}

// A dashboard the caller has just written. It skips the visibility filter, so the dashboard
// comes back even when it holds no project the caller reads.
export async function readHomeDashboard(
  id: number,
  userId: string,
): Promise<HomeDashboardRow | null> {
  return (await selectDashboards(userId, eq(homeDashboard.id, id), false))[0] ?? null;
}

async function replaceSources(tx: DbExecutor, dashboardId: number, sources: Partial<Sources>) {
  if (sources.teamIds) {
    await tx.delete(homeDashboardTeam).where(eq(homeDashboardTeam.dashboardId, dashboardId));
    const teamIds = [...new Set(sources.teamIds)];
    if (teamIds.length > 0) {
      await tx.insert(homeDashboardTeam).values(teamIds.map((teamId) => ({ dashboardId, teamId })));
    }
  }
  if (sources.projectIds) {
    await tx.delete(homeDashboardProject).where(eq(homeDashboardProject.dashboardId, dashboardId));
    const projectIds = [...new Set(sources.projectIds)];
    if (projectIds.length > 0) {
      await tx
        .insert(homeDashboardProject)
        .values(projectIds.map((projectId) => ({ dashboardId, projectId })));
    }
  }
}

export async function createHomeDashboard(
  input: Sources & {
    workspaceId: number;
    name: string;
    layout?: unknown;
    ownerUserId: string | null;
  },
): Promise<number> {
  return db.transaction(async (tx) => {
    const [{ pos }] = await tx
      .select({ pos: sql<number>`COALESCE(MAX(${homeDashboard.position}) + 1, 0)` })
      .from(homeDashboard)
      .where(eq(homeDashboard.workspaceId, input.workspaceId));
    const [row] = await tx
      .insert(homeDashboard)
      .values({
        workspaceId: input.workspaceId,
        name: input.name,
        layout: input.layout ?? [],
        position: Number(pos),
        isPrivate: input.ownerUserId !== null,
        ownerUserId: input.ownerUserId,
      })
      .returning({ id: homeDashboard.id });
    await replaceSources(tx, row.id, input);
    return row.id;
  });
}

export async function updateHomeDashboard(
  id: number,
  patch: Partial<Sources> & { name?: string; layout?: unknown; isPrivate?: boolean },
  userId: string,
): Promise<void> {
  const { name, layout, isPrivate } = patch;
  // Named one by one, so the workspace is never written here, whatever the request body holds.
  const changes = Object.fromEntries(
    Object.entries({ name, layout, isPrivate }).filter(([, value]) => value !== undefined),
  );
  // A private dashboard belongs to whoever made it private.
  if (isPrivate !== undefined) changes.ownerUserId = isPrivate ? userId : null;
  await db.transaction(async (tx) => {
    if (Object.keys(changes).length > 0) {
      await tx.update(homeDashboard).set(changes).where(eq(homeDashboard.id, id));
    }
    await replaceSources(tx, id, patch);
  });
}

export async function deleteHomeDashboard(id: number): Promise<void> {
  await db.delete(homeDashboard).where(eq(homeDashboard.id, id));
}
