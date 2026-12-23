import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatAgent } from '@/lib/api/endpoints/agents';
import { chatAgentGroups } from './chatAgentGroups';

const agent = (id: number, teamId: number, over: Partial<ChatAgent> = {}) =>
  ({ id, teamId, name: `Agent ${id}`, ...over }) as ChatAgent;

describe('chatAgentGroups', () => {
  it('keeps the agents of a project in one group with no name', () => {
    assert.deepEqual(chatAgentGroups([agent(1, 7), agent(2, 7)]), [
      { teamId: 7, team: null, agents: [agent(1, 7), agent(2, 7)] },
    ]);
  });

  it('groups agents by team, ordered by its name', () => {
    const a = agent(1, 1, { teamName: 'Sales' });
    const b = agent(2, 2, { teamName: 'Ops' });
    const c = agent(3, 3, { teamName: 'Design' });
    const d = agent(4, 2, { teamName: 'Ops' });
    assert.deepEqual(
      chatAgentGroups([a, b, c, d]).map((group) => [group.team, group.agents.map((x) => x.id)]),
      [
        ['Design', [3]],
        ['Ops', [2, 4]],
        ['Sales', [1]],
      ],
    );
  });
});
