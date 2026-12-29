import { agentSkill, agentSkillLink, aiAgent, db, team, type DbExecutor } from '@repo/db';
import { and, desc, eq, inArray, isNull, ne, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { teamsWithPermission } from '#shared/access';
import { getWorkspaceRole } from '#modules/workspaces/service';
import { availableSkill, bothSides, type SkillLibrary } from './access';
import type { SkillRow } from './service';

const skill = alias(agentSkill, 'skill');
const namesake = alias(agentSkill, 'namesake');

const sameContent = sql<boolean>`coalesce(${agentSkill.contentHash} = ${skill.contentHash}, false)`;
const sameName = eq(agentSkill.name, skill.name);
// A copy of `skill` is on the other side of the workspace and has its text or its name.
const isCopy = and(
  sql`(${agentSkill.teamId} is null) <> (${skill.teamId} is null)`,
  or(sameContent, sameName),
);

const NO_AGENTS = { movedAgents: 0, changedAgents: 0, losingAgents: 0 };

// Adds to each listed skill its copies, the skill itself included, and what deleting each one
// the reader may delete does to the agents that use it. A skill without copies gets none.
export async function withCopies(
  page: { items: SkillRow[]; total: number },
  library: SkillLibrary,
  userId: string,
) {
  const ids = page.items.map((item) => item.id);
  const found = await db
    .select({
      of: skill.id,
      id: agentSkill.id,
      name: agentSkill.name,
      teamId: agentSkill.teamId,
      workspaceId: agentSkill.workspaceId,
      teamName: team.name,
      sameContent,
    })
    .from(skill)
    .innerJoin(agentSkill, and(bothSides(library), or(eq(agentSkill.id, skill.id), isCopy)))
    .leftJoin(team, eq(team.id, agentSkill.teamId))
    .where(inArray(skill.id, ids))
    .orderBy(team.name, desc(sameName), agentSkill.id);
  const copies = found.filter((copy) =>
    found.some((other) => other.of === copy.of && other.id !== copy.id),
  );

  const workspaceId = copies.find((copy) => copy.workspaceId !== null)?.workspaceId;
  const [teams, workspaceRole] = await Promise.all([
    teamsWithPermission(
      [...new Set(copies.flatMap((copy) => copy.teamId ?? []))],
      userId,
      'agent_skills',
      'delete',
    ),
    workspaceId == null ? null : getWorkspaceRole(workspaceId, userId),
  ]);
  const deletable = new Set(
    copies
      .filter((copy) => (copy.teamId === null ? workspaceRole : teams.has(copy.teamId)))
      .map((copy) => copy.id),
  );
  const agents = new Map([...deletable].map((id) => [id, { ...NO_AGENTS }]));
  for (const move of await replacements([...deletable])) {
    const count = agents.get(move.deletedId)!;
    if (move.skillId === null) count.losingAgents++;
    else if (move.sameContent) count.movedAgents++;
    else count.changedAgents++;
  }

  return {
    ...page,
    items: page.items.map((item) => ({
      ...item,
      copies: copies
        .filter((copy) => copy.of === item.id)
        .map(({ of: _, ...copy }) => ({
          ...copy,
          deletable: deletable.has(copy.id),
          ...(agents.get(copy.id) ?? NO_AGENTS),
        })),
    })),
  };
}

// The skill each agent gets when one it uses is deleted, or null. In place of a team's skill it is
// the shared one with the same text, else the one of the same name. In place of a shared skill it
// is only a team's skill with the same text: the author of another text may have no access to the
// agent. That skill must also be one the team can turn on.
export function replacements(skillIds: number[], executor: DbExecutor = db) {
  const overriding = executor
    .select({ id: namesake.id })
    .from(namesake)
    .where(
      and(
        eq(namesake.workspaceId, skill.workspaceId),
        eq(namesake.name, agentSkill.name),
        ne(namesake.id, skill.id),
      ),
    );
  const copy = executor
    .select({ id: agentSkill.id, contentHash: agentSkill.contentHash })
    .from(agentSkill)
    .where(
      and(
        availableSkill(aiAgent.teamId),
        isCopy,
        or(isNull(agentSkill.teamId), and(sameContent, notExists(overriding))),
      ),
    )
    .orderBy(desc(sameContent), desc(sameName), agentSkill.id)
    .limit(1)
    .as('copy');
  return executor
    .select({
      deletedId: agentSkillLink.skillId,
      agentId: agentSkillLink.agentId,
      skillId: copy.id,
      sameContent: sql<boolean>`coalesce(${copy.contentHash} = ${skill.contentHash}, false)`,
    })
    .from(agentSkillLink)
    .innerJoin(skill, eq(skill.id, agentSkillLink.skillId))
    .innerJoin(aiAgent, eq(aiAgent.id, agentSkillLink.agentId))
    .leftJoinLateral(copy, sql`true`)
    .where(inArray(agentSkillLink.skillId, skillIds));
}

// Locks a skill and its copies by id, so two people who delete a copy each do not deadlock.
export function lockCopies(id: number, library: SkillLibrary, executor: DbExecutor) {
  return executor
    .select({ id: agentSkill.id })
    .from(agentSkill)
    .innerJoin(skill, eq(skill.id, id))
    .where(and(bothSides(library), or(eq(agentSkill.id, id), isCopy)))
    .orderBy(agentSkill.id)
    .for('update', { of: agentSkill });
}
