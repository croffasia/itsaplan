import { eq } from 'drizzle-orm';
import { db, type DbExecutor } from './client';
import { project, team, workspace, workspaceManager } from './schema';

export async function teamWorkspaceId(teamId: number, executor: DbExecutor): Promise<number> {
  const [row] = await executor
    .select({ workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, teamId));
  if (!row) throw new Error(`Team ${teamId} does not exist`);
  return row.workspaceId;
}

export async function projectWorkspaceId(
  projectId: number,
  executor: DbExecutor = db,
): Promise<number> {
  const [row] = await executor
    .select({ workspaceId: team.workspaceId })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(eq(project.id, projectId));
  if (!row) throw new Error(`Project ${projectId} does not exist`);
  return row.workspaceId;
}

// A workspace with `ownerId` as its owner. Run it in a transaction so neither row is
// written without the other. The caller picks a free slug (freeSlug).
export async function createWorkspace(
  executor: DbExecutor,
  name: string,
  ownerId: string,
  slug: string,
): Promise<number> {
  const [row] = await executor
    .insert(workspace)
    .values({ name, slug })
    .returning({ id: workspace.id });
  await executor
    .insert(workspaceManager)
    .values({ workspaceId: row!.id, userId: ownerId, role: 'owner' });
  return row!.id;
}
