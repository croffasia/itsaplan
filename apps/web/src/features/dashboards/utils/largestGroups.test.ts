import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { largestGroups } from './largestGroups';

const group = (name: string, count: number) => ({ name, count });

describe('largestGroups', () => {
  it('keeps the largest groups in their own order and leaves out the rest', () => {
    const { shown, rest } = largestGroups(
      [group('backlog', 5), group('todo', 0), group('doing', 9), group('done', 7)],
      2,
    );
    assert.deepEqual(
      shown.map((g) => g.name),
      ['doing', 'done'],
    );
    assert.deepEqual(
      rest.map((g) => g.name),
      ['backlog', 'todo'],
    );
  });

  it('takes the first of groups of equal size', () => {
    const { shown } = largestGroups([group('a', 1), group('b', 1), group('c', 1)], 2);
    assert.deepEqual(
      shown.map((g) => g.name),
      ['a', 'b'],
    );
  });

  it('shows every group within the limit, empty ones too', () => {
    const groups = [group('a', 0), group('b', 3)];
    assert.deepEqual(largestGroups(groups, 10), { shown: groups, rest: [] });
  });
});
