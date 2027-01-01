import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDays } from './cycleReport';

describe('formatDays', () => {
  it('rounds to one decimal the way toFixed does', () => {
    assert.equal(formatDays(1.15), '1.1d');
    assert.equal(formatDays(2.34), '2.3d');
    assert.equal(formatDays(3), '3d');
  });
});
