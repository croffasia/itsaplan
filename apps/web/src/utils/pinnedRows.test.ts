import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { headersOver, sectionEnd, type PinnedRow } from './pinnedRows';

const group: PinnedRow = { level: 0, gap: 0 };
const sub: PinnedRow = { level: 1, gap: 8 };
// Two groups: the first with two sub-groups, the second with none.
const rows = [group, sub, null, null, sub, null, group, null];

describe('headersOver', () => {
  it('finds the group and the sub-group a row is in', () => {
    assert.deepEqual(headersOver(rows, 3), [0, 1]);
    assert.deepEqual(headersOver(rows, 5), [0, 4]);
    assert.deepEqual(headersOver(rows, 7), [6]);
  });

  it('counts a header itself', () => {
    assert.deepEqual(headersOver(rows, 0), [0]);
    assert.deepEqual(headersOver(rows, 4), [0, 4]);
  });

  it('finds none in a list without groups', () => {
    assert.deepEqual(headersOver([null, null], 1), []);
  });
});

describe('sectionEnd', () => {
  it('ends a sub-group at the next header, and a group at the next group', () => {
    assert.equal(sectionEnd(rows, 1), 4);
    assert.equal(sectionEnd(rows, 4), 6);
    assert.equal(sectionEnd(rows, 0), 6);
    assert.equal(sectionEnd(rows, 6), 8);
  });
});
