import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { topChatAgents } from './topChatAgents';

const agents = [1, 2, 3, 4, 5].map((id) => ({ id }));
const ids = (list: { id: number }[]) => list.map(({ id }) => id);

describe('topChatAgents', () => {
  it('offers the first three of the ranking', () => {
    assert.deepEqual(ids(topChatAgents(agents, [4, 2, 5, 1, 3], 2)), [4, 2, 5]);
  });

  it('puts an agent the ranking does not name after the ranked ones', () => {
    assert.deepEqual(ids(topChatAgents(agents, [5, 3], 5)), [5, 3, 1]);
  });

  it('keeps the agents in their own order without a ranking', () => {
    assert.deepEqual(ids(topChatAgents(agents, [], 1)), [1, 2, 3]);
  });

  it('puts the agent the chat is with in the last place when it is outside the top', () => {
    assert.deepEqual(ids(topChatAgents(agents, [4, 2, 5, 1, 3], 3)), [4, 2, 3]);
  });

  it('offers the top alone when the agent the chat is with is not among the agents', () => {
    assert.deepEqual(ids(topChatAgents(agents, [4, 2, 5], 9)), [4, 2, 5]);
  });
});
