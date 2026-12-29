import { expect, it } from 'bun:test';
import { dayIn } from '../../source-day';

it.each([
  ['America/Los_Angeles', '2026-02-11T01:00:00.000Z', '2026-02-10'],
  ['Asia/Tokyo', '2026-02-10T22:00:00.000Z', '2026-02-11'],
  ['UTC', '2026-02-10T22:00:00.000Z', '2026-02-10'],
  ['America/Los_Angeles', '2026-02-10', '2026-02-10'],
  ['Not/A_Zone', '2026-02-10T22:00:00.000Z', '2026-02-10'],
])('reads the day in %s of %s as %s', (timezone, value, day) => {
  expect(dayIn(timezone, value)).toBe(day);
});
