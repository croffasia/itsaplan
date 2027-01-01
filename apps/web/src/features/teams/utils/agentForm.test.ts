import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialAgentValue, isAgentFormValid, suggestUsername } from './agentForm';

const withUsername = (username: string) => ({ ...initialAgentValue(), name: 'Bot', username });

describe('agent handle', () => {
  it('takes only a handle a mention can name, or the one already saved', () => {
    assert.equal(isAgentFormValid(withUsername('triage.bot')), true);
    for (const username of ['bot-', '.bot'])
      assert.equal(isAgentFormValid(withUsername(username)), false);
    assert.equal(isAgentFormValid(withUsername('bot-'), 'bot-'), true);
  });

  it('suggests no dash at the end of a name cut to 64 characters', () => {
    assert.equal(suggestUsername(`${'a'.repeat(63)} bot`), 'a'.repeat(63));
  });
});
