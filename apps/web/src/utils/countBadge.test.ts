import assert from 'node:assert/strict';
import { it } from 'node:test';
import { countBadge } from './countBadge';

it('shows a count up to 99 as it is and a larger one as 99+', () => {
  assert.equal(countBadge(1), '1');
  assert.equal(countBadge(99), '99');
  assert.equal(countBadge(100), '99+');
});
