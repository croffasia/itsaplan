import assert from 'node:assert/strict';
import { it } from 'node:test';
import { telegramPatch } from './useTelegramForm';

it('sends a typed token only while Telegram is on', () => {
  assert.deepEqual(telegramPatch(true, '123:abc'), { enabled: true, botToken: '123:abc' });
  assert.deepEqual(telegramPatch(true, ''), { enabled: true });
  assert.deepEqual(telegramPatch(false, '123:abc'), { enabled: false });
});
