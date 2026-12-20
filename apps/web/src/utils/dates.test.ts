import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  addPersianMonths,
  formatDateTime,
  formatDateTimeRange,
  formatTime,
  setDisplayTimeFormat,
  setDisplayTimezone,
  toDateStr,
} from './dates';

describe('addPersianMonths', () => {
  it('steps to day 1 of the next or previous solar Hijri month', () => {
    const aban21 = new Date(2026, 10, 12);
    assert.equal(toDateStr(addPersianMonths(aban21, 1)), '2026-11-22');
    assert.equal(toDateStr(addPersianMonths(aban21, -1)), '2026-09-23');
    assert.equal(toDateStr(addPersianMonths(aban21, 0)), '2026-10-23');
    // 29 Esfand 1405 is the last day of the year.
    assert.equal(toDateStr(addPersianMonths(new Date(2027, 2, 20), 1)), '2027-03-21');
  });
});

describe('the clock times are written on', () => {
  afterEach(() => {
    setDisplayTimeFormat('system');
    setDisplayTimezone('');
  });

  // The words around the time differ between engines ("Jul 2, 2025, 14:05" or
  // "Jul 2, 2025 at 14:05"), so only the time is compared.
  it('is the one the user picked', () => {
    setDisplayTimezone('UTC');
    setDisplayTimeFormat('24h');
    assert.ok(formatDateTime('2025-07-02T09:05:00Z').endsWith('09:05'));
    assert.equal(formatTime('2025-07-02T14:05:00Z'), '14:05');
    assert.ok(
      formatDateTimeRange('2025-07-02T14:05:00Z', '2025-07-02T15:30:00Z').endsWith('14:05 – 15:30'),
    );

    setDisplayTimeFormat('12h');
    assert.ok(formatDateTime('2025-07-02T09:05:00Z').endsWith('9:05 AM'));
    assert.equal(formatTime('2025-07-02T14:05:00Z'), '2:05 PM');
    assert.ok(
      formatDateTimeRange('2025-07-02T14:05:00Z', '2025-07-02T15:30:00Z').endsWith(
        '2:05 PM – 3:30 PM',
      ),
    );
  });
});
