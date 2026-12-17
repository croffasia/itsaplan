import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ChatAgent } from '@/lib/api/endpoints/agents';
import { offersChat } from './chatAgents';

const agent = (patch: Partial<ChatAgent>) =>
  ({
    kind: 'external',
    chatEnabled: true,
    runnerScope: 'owner',
    ownerUserId: 'owner',
    ...patch,
  }) as ChatAgent;

describe('offersChat', () => {
  it('offers an agent available only to its owner to the owner alone', () => {
    assert.equal(offersChat(agent({}), 'owner'), true);
    assert.equal(offersChat(agent({}), 'someone'), false);
  });

  it('offers it to anyone once the owner is gone, and any agent available to everyone', () => {
    assert.equal(offersChat(agent({ ownerUserId: null }), 'someone'), true);
    assert.equal(offersChat(agent({ runnerScope: 'team' }), 'someone'), true);
    assert.equal(offersChat(agent({ kind: 'internal' }), 'someone'), true);
  });

  it('never offers an agent whose chat is off', () => {
    assert.equal(offersChat(agent({ chatEnabled: false }), 'owner'), false);
  });
});
