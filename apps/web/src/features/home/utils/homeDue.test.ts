import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { homeDue, weekEndOf } from './homeDue';

describe('homeDue', () => {
  const today = '2026-12-09';
  const weekEnd = '2026-12-13';

  it('puts a due date before, on, within and past the week of today', () => {
    assert.equal(homeDue('2026-12-08', today, weekEnd), 'overdue');
    assert.equal(homeDue('2026-12-09', today, weekEnd), 'today');
    assert.equal(homeDue('2026-12-13', today, weekEnd), 'thisWeek');
    assert.equal(homeDue('2026-12-14', today, weekEnd), 'later');
    assert.equal(homeDue(null, today, weekEnd), 'none');
  });

  it('ends the week on Sunday where it starts on Monday', () => {
    assert.equal(weekEndOf(new Date(2026, 11, 9)), '2026-12-13');
    assert.equal(weekEndOf(new Date(2026, 11, 13)), '2026-12-13');
    assert.equal(weekEndOf(new Date(2026, 11, 14)), '2026-12-20');
  });
});
