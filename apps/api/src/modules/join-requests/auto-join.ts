import { db, project, team, teamMember, teamRole, workspace } from '@repo/db';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getAuthSettings, personalWorkspacesOn, type AutoJoin } from '@repo/auth';
import { HttpError } from '#shared/lib';
import { assertTeamOpen } from '#shared/workspace-locks';
import { countReceivedInvites } from '#modules/invites/service';
import { getMemberRole } from '#modules/roles/service';
import { assertSeatFree, teamSeatLimit } from '#modules/teams/service';
import { joinTeamAndProject } from './service';

// Where god may send new accounts: every team with its workspace, its open projects and the roles
// it assigns.
export async function listJoinTargets() {
  const [teams, projects, roles] = await Promise.all([
    db
      .select({
        id: team.id,
        name: team.name,
        image: team.image,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        workspaceColor: workspace.color,
        workspaceImage: workspace.image,
      })
      .from(team)
      .innerJoin(workspace, eq(workspace.id, team.workspaceId))
      .orderBy(asc(workspace.name), asc(workspace.id), asc(team.name), asc(team.id)),
    db
      .select({ id: project.id, key: project.key, name: project.name, teamId: project.teamId })
      .from(project)
      .where(isNull(project.archivedAt))
      .orderBy(asc(project.name), asc(project.id)),
    db
      .select({
        id: teamRole.id,
        name: teamRole.name,
        teamId: teamRole.teamId,
        isDefault: teamRole.isDefault,
      })
      .from(teamRole)
      .orderBy(asc(sql`${teamRole.teamId} IS NOT NULL`), asc(teamRole.id)),
  ]);
  return teams.map((row) => ({
    ...row,
    projects: projects
      .filter((one) => one.teamId === row.id)
      .map(({ teamId: _teamId, ...one }) => one),
    roles: roles
      .filter((one) => one.teamId === null || one.teamId === row.id)
      .map(({ teamId: _teamId, ...one }) => one),
  }));
}

// The team, the project of it and the role the setting names, or a 400 that says which is gone.
export async function resolveJoinTarget(target: AutoJoin) {
  const [targetTeam] = await db
    .select({ teamId: team.id, workspaceId: team.workspaceId })
    .from(team)
    .where(eq(team.id, target.teamId));
  if (!targetTeam) throw new HttpError(400, 'The team does not exist');
  if (target.projectId === null) return { ...targetTeam, project: null };
  const [targetProject] = await db
    .select({ id: project.id })
    .from(project)
    .where(
      and(
        eq(project.id, target.projectId),
        eq(project.teamId, targetTeam.teamId),
        isNull(project.archivedAt),
      ),
    );
  if (!targetProject) throw new HttpError(400, 'The project is not an open project of the team');
  const role = await getMemberRole(targetTeam.teamId, target.roleId);
  if (!role) throw new HttpError(400, 'The team has no such role');
  return { ...targetTeam, project: { id: targetProject.id, roleId: role.id } };
}

// What auto-join did for one account.
export interface AutoJoined {
  userId: string;
  workspaceId: number;
  teamId: number;
  teamRole: AutoJoin['teamRole'];
  projectId: number | null;
  roleId: number | null;
}

type AutoJoinListener = (joined: AutoJoined) => void | Promise<void>;

const listeners: AutoJoinListener[] = [];

// Hands each account auto-join put into a team to an extension of the api, once it joined. A
// listener that throws is logged and does not undo the join. Returns the call that removes the
// listener.
export function onAutoJoin(listener: AutoJoinListener): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
}

// Puts a new account into the team the auth settings name (autoJoin), unless it holds an
// invitation: it joins through that. A team gone since, a locked workspace or no free seat leaves
// the account to ask to join instead. While everyone gets a workspace of their own, the account
// starts there. An account put into a team while its address waited for confirmation is left
// as it is.
export async function joinNewAccount(account: { id: string; email: string }): Promise<void> {
  const target = (await getAuthSettings()).autoJoin;
  if (!target || (await personalWorkspacesOn())) return;
  if ((await countReceivedInvites(account.email)) > 0) return;
  const [inTeam] = await db
    .select({ teamId: teamMember.teamId })
    .from(teamMember)
    .where(eq(teamMember.userId, account.id))
    .limit(1);
  if (inTeam) return;
  const resolved = await resolveJoinTarget(target);
  await assertTeamOpen(resolved.teamId);
  const maxSeats = await teamSeatLimit(resolved.teamId);
  await db.transaction(async (tx) => {
    await assertSeatFree(tx, resolved.teamId, account.id, maxSeats);
    await joinTeamAndProject(tx, {
      userId: account.id,
      teamId: resolved.teamId,
      teamRole: target.teamRole,
      project: resolved.project,
    });
  });
  const joined: AutoJoined = {
    userId: account.id,
    workspaceId: resolved.workspaceId,
    teamId: resolved.teamId,
    teamRole: target.teamRole,
    projectId: resolved.project?.id ?? null,
    roleId: resolved.project?.roleId ?? null,
  };
  for (const listener of listeners) {
    try {
      await listener(joined);
    } catch (err) {
      console.error('[auto-join] listener failed:', err);
    }
  }
}
