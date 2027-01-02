import { expect, it } from 'bun:test';
import { dayIn, isCalendarDay } from '../../source-day';

it.each([
  ['America/Los_Angeles', '2026-02-11T01:00:00.000Z', '2026-02-10'],
  ['Asia/Tokyo', '2026-02-10T22:00:00.000Z', '2026-02-11'],
  ['UTC', '2026-02-10T22:00:00.000Z', '2026-02-10'],
  ['America/Los_Angeles', '2026-02-10', '2026-02-10'],
  ['Not/A_Zone', '2026-02-10T22:00:00.000Z', '2026-02-10'],
])('reads the day in %s of %s as %s', (timezone, value, day) => {
  expect(dayIn(timezone, value)).toBe(day);
});

it.each([
  ['2026-02-28', true],
  ['2028-02-29', true],
  ['0001-01-01', true],
  ['2026-02-29', false],
  ['2100-02-29', false],
  ['2026-02-30', false],
  ['2026-04-31', false],
  ['2026-13-01', false],
  ['2026-00-10', false],
  ['0000-01-01', false],
  ['2026-1-05', false],
  ['yesterday', false],
])('reads %s as a calendar day: %s', (value, expected) => {
  expect(isCalendarDay(value)).toBe(expected);
});
