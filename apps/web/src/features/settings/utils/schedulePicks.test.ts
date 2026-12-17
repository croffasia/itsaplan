import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ownOrFirst } from './schedulePicks';

const agents = [{ id: 3 }, { id: 5 }];

describe('ownOrFirst', () => {
  it('keeps what a new schedule picked among the items', () => {
    assert.equal(ownOrFirst('5', agents, false), '5');
  });

  it("takes the first item while a new schedule has picked none of the project's", () => {
    assert.equal(ownOrFirst('', agents, false), '3');
    assert.equal(ownOrFirst('9', agents, false), '3');
    assert.equal(ownOrFirst('9', [], false), '');
  });

  it('keeps what an edited schedule has', () => {
    assert.equal(ownOrFirst('9', agents, true), '9');
  });
});
