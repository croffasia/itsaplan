import type { ChatAgent } from '@/lib/api/endpoints/agents';

type ChatAgentGroup<T extends ChatAgent> = {
  teamId: number;
  team: string | null;
  workspace: string | null;
  agents: T[];
};

// The agents by team, ordered by workspace and then team. Only the home page's agents name
// their team: a project's agents are of one team and make one group with no name.
export function chatAgentGroups<T extends ChatAgent>(agents: T[]): ChatAgentGroup<T>[] {
  const groups = new Map<number, ChatAgentGroup<T>>();
  for (const agent of agents) {
    const group = groups.get(agent.teamId) ?? {
      teamId: agent.teamId,
      team: agent.teamName ?? null,
      workspace: agent.workspaceName ?? null,
      agents: [],
    };
    group.agents.push(agent);
    groups.set(agent.teamId, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      (a.workspace ?? '').localeCompare(b.workspace ?? '') ||
      (a.team ?? '').localeCompare(b.team ?? ''),
  );
}
