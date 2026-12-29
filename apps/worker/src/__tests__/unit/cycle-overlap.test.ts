import { describe, expect, it } from 'bun:test';
import type { CanonicalCycle } from '../../canonical';
import { endBeforeNextStarts, fitDates } from '../../cycle-overlap';

const cycle = (sourceId: string, startDate: string, endDate: string): CanonicalCycle => ({
  sourceId,
  name: sourceId,
  startDate,
  endDate,
});

describe('endBeforeNextStarts', () => {
  it('sorts the cycles and gives the day two of them meet on to the later one', () => {
    const cycles = endBeforeNextStarts([
      cycle('b', '2026-01-15', '2026-01-29'),
      cycle('a', '2026-01-01', '2026-01-15'),
      cycle('c', '2026-01-29', '2026-02-12'),
      cycle('day', '2026-02-20', '2026-02-20'),
    ]);
    expect(cycles.map((c) => [c.sourceId, c.startDate, c.endDate])).toEqual([
      ['a', '2026-01-01', '2026-01-14'],
      ['b', '2026-01-15', '2026-01-28'],
      ['c', '2026-01-29', '2026-02-12'],
      ['day', '2026-02-20', '2026-02-20'],
    ]);
  });
});

describe('fitDates', () => {
  const march = { startDate: '2026-03-10', endDate: '2026-03-20' };

  it.each([
    ['2026-03-01', '2026-03-09'],
    ['2026-03-21', '2026-03-31'],
  ])('keeps the dates beside a cycle of %s to %s', (startDate, endDate) => {
    expect(fitDates(march, [{ startDate, endDate }])).toEqual({ dates: march });
  });

  it('gives up a first or a last day another cycle has', () => {
    const taken = [
      { startDate: '2026-03-01', endDate: '2026-03-10' },
      { startDate: '2026-03-20', endDate: '2026-03-31' },
    ];
    expect(fitDates(march, taken)).toEqual({
      dates: { startDate: '2026-03-11', endDate: '2026-03-19' },
    });
  });

  it.each([
    ['2026-03-10', '2026-03-20'],
    ['2026-03-01', '2026-03-12'],
    ['2026-03-18', '2026-03-31'],
    ['2026-03-12', '2026-03-14'],
    ['2026-01-01', '2026-12-31'],
  ])('is parallel to a cycle of %s to %s', (startDate, endDate) => {
    const other = { startDate, endDate };
    expect(fitDates(march, [other])).toEqual({ parallelTo: other });
  });

  it('is parallel to the cycle that has its only day', () => {
    const day = { startDate: '2026-03-10', endDate: '2026-03-10' };
    expect(fitDates(day, [march])).toEqual({ parallelTo: march });
  });
});
