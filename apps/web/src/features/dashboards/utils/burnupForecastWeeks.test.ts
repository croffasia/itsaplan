import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { burnupForecastWeeks } from './burnupForecastWeeks';

describe('burnupForecastWeeks', () => {
  it('keeps the rate window inside the period', () => {
    assert.equal(burnupForecastWeeks(30, 8), 4);
    assert.equal(burnupForecastWeeks(30, 4), 4);
    assert.equal(burnupForecastWeeks(60, 8), 8);
    assert.equal(burnupForecastWeeks(90, 2), 2);
  });
});
