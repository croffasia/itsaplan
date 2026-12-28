import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLimitHours } from './dailyLimit';

describe('parseLimitHours', () => {
  it('reads whole and half hours', () => {
    assert.equal(parseLimitHours('8'), 480);
    assert.equal(parseLimitHours(' 7.5 '), 450);
    assert.equal(parseLimitHours('7,5'), 450);
    assert.equal(parseLimitHours('24'), 1440);
  });

  it('reads an empty field as no limit', () => {
    assert.equal(parseLimitHours(' '), null);
  });

  it('refuses what the API does not take', () => {
    for (const typed of ['0', '-1', '24.5', '7.3', '8h']) {
      assert.equal(parseLimitHours(typed), undefined, typed);
    }
  });
});
