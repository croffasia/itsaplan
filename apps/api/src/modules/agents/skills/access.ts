import { agentSkill, type aiAgent, db, team } from '@repo/db';
import { and, eq, inArray, or } from 'drizzle-orm';

export function sharedSkill(teamId: number | typeof aiAgent.teamId) {
  const workspace = db.select({ id: team.workspaceId }).from(team).where(eq(team.id, teamId));
  return inArray(agentSkill.workspaceId, workspace);
}

// What a team and its agents can read. Writes check the owner alone.
export function availableSkill(teamId: number | typeof aiAgent.teamId) {
  return or(eq(agentSkill.teamId, teamId), sharedSkill(teamId));
}

// The team's skills that share a name with a skill of the workspace, which goes before them.
export function overridden(teamId: number) {
  const names = db.select({ name: agentSkill.name }).from(agentSkill).where(sharedSkill(teamId));
  return and(eq(agentSkill.teamId, teamId), inArray(agentSkill.name, names));
}

export type SkillLibrary = { teamId: number } | { workspaceId: number };

// The library with the ones on its other side: the workspace's for a team, every team's for a
// workspace.
export function bothSides(library: SkillLibrary) {
  if ('teamId' in library) return availableSkill(library.teamId);
  const { workspaceId } = library;
  const teams = db.select({ id: team.id }).from(team).where(eq(team.workspaceId, workspaceId));
  return or(eq(agentSkill.workspaceId, workspaceId), inArray(agentSkill.teamId, teams));
}
