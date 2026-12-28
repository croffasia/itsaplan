import { agentSkill, type aiAgent, db, team } from '@repo/db';
import { eq, inArray, or } from 'drizzle-orm';

// Shared by the picker, the agent's links and read_skill. Writes check the owner alone.
export function availableSkill(teamId: number | typeof aiAgent.teamId) {
  const workspace = db.select({ id: team.workspaceId }).from(team).where(eq(team.id, teamId));
  return or(eq(agentSkill.teamId, teamId), inArray(agentSkill.workspaceId, workspace));
}
