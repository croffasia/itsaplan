import { db, project, projectColumn, team } from '@repo/db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { projectAccesses } from '#shared/access';
import { HttpError } from '#shared/lib';
import { boundProjectIds, isMcpRequest, noteWorkedProjects } from '#shared/mcp-request';
import { hasPermission, type PermissionAction } from '#shared/permissions';
import type { ProjectAccess } from '#shared/workspace-roles';
import { seesWorkspace } from '#modules/workspaces/service';

export interface ScheduleProject {
  id: number;
  can: Record<Exclude<PermissionAction, 'read'>, boolean>;
}

const allows = (access: ProjectAccess, action: PermissionAction) =>
  access.role === 'owner' || hasPermission(access.permissions, 'agent_schedules', action);

// The projects of the workspace whose schedules the person reads, outside archived projects and
// locked workspaces, and of those the ones `wanted` names when it names any, with what they may
// do to the schedules of each. A project `wanted` names that they may not read is left out, as
// one of another workspace is, so the answer tells nothing of it. Over MCP only the projects open
// to it count, and an agent's run keeps to the projects it works in.
export async function scheduleProjects(
  userId: string,
  workspaceId: number,
  wanted: number[] | null,
  headers: Headers,
): Promise<ScheduleProject[]> {
  if (!(await seesWorkspace(workspaceId, userId))) throw new HttpError(404, 'Workspace not found');
  const bound = boundProjectIds(headers);
  const accesses = await projectAccesses(userId, { mcpOnly: isMcpRequest(headers) });
  const ids = [...accesses]
    .filter(
      ([id, access]) =>
        allows(access, 'read') &&
        (!wanted || wanted.includes(id)) &&
        (bound == null || bound.includes(id)),
    )
    .map(([id]) => id);
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .innerJoin(team, eq(team.id, project.teamId))
    .where(and(inArray(project.id, ids), eq(team.workspaceId, workspaceId)))
    .orderBy(project.id);
  noteWorkedProjects(
    headers,
    rows.map((row) => row.id),
  );
  return rows.map(({ id }) => {
    const access = accesses.get(id)!;
    return {
      id,
      can: {
        create: allows(access, 'create'),
        edit: allows(access, 'edit'),
        delete: allows(access, 'delete'),
      },
    };
  });
}

// The columns of each project, in their order, which a list names a schedule's column by.
export async function projectColumns(projectIds: number[]) {
  const byProject = new Map<number, { id: number; name: string }[]>(
    projectIds.map((id) => [id, []]),
  );
  if (projectIds.length === 0) return byProject;
  const rows = await db
    .select({ id: projectColumn.id, name: projectColumn.name, projectId: projectColumn.projectId })
    .from(projectColumn)
    .where(inArray(projectColumn.projectId, projectIds))
    .orderBy(asc(projectColumn.position), asc(projectColumn.id));
  for (const row of rows) byProject.get(row.projectId)!.push({ id: row.id, name: row.name });
  return byProject;
}
