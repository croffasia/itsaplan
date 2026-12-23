import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSubgroupFolded, toggleSubgroup } from './subgroupFold';

describe('a sub-group', () => {
  it('starts folded when empty and open when it holds issues', () => {
    const marks = new Set<string>();
    assert.equal(isSubgroupFolded(marks, 'a', 0), true);
    assert.equal(isSubgroupFolded(marks, 'a', 2), false);
  });

  it('opened while empty stays open once it gets an issue, also when it was folded before', () => {
    const marks = new Set(['a']);
    toggleSubgroup(marks, 'a', 0);
    assert.equal(isSubgroupFolded(marks, 'a', 0), false);
    assert.equal(isSubgroupFolded(marks, 'a', 1), false);
  });

  it('folded again while empty opens once it gets an issue', () => {
    const marks = new Set<string>();
    toggleSubgroup(marks, 'a', 0);
    toggleSubgroup(marks, 'a', 0);
    assert.equal(isSubgroupFolded(marks, 'a', 0), true);
    assert.equal(isSubgroupFolded(marks, 'a', 1), false);
  });

  it('folded with issues stays folded whatever it holds, until it is opened', () => {
    const marks = new Set<string>();
    toggleSubgroup(marks, 'a', 2);
    assert.equal(isSubgroupFolded(marks, 'a', 5), true);
    assert.equal(isSubgroupFolded(marks, 'a', 0), true);
    toggleSubgroup(marks, 'a', 5);
    assert.equal(isSubgroupFolded(marks, 'a', 5), false);
    assert.equal(isSubgroupFolded(marks, 'a', 0), true);
  });
});
