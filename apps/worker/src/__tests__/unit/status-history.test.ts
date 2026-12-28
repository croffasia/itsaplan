import { describe, it, expect } from 'bun:test';
import { statusStretches } from '../../status-history';

const CREATED = new Date('2025-01-01T10:00:00.000Z');
const at = (day: number, hour = 9) =>
  `2025-01-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00.000Z`;

describe('statusStretches', () => {
  it('keeps the issue in its column from creation when the source gave no history', () => {
    expect(statusStretches(CREATED, 7, [])).toEqual([
      { columnId: 7, enteredAt: CREATED, leftAt: null },
    ]);
  });

  it('chains the stretches, each leaving where the next enters', () => {
    const stretches = statusStretches(CREATED, 4, [
      { columnId: 1, enteredAt: at(1) },
      { columnId: 2, enteredAt: at(3) },
      { columnId: 3, enteredAt: at(8) },
      { columnId: 4, enteredAt: at(10) },
    ]);
    expect(stretches.map((s) => s.columnId)).toEqual([1, 2, 3, 4]);
    expect(stretches[0]!.enteredAt).toEqual(CREATED);
    expect(stretches[0]!.leftAt).toEqual(new Date(at(3)));
    expect(stretches[3]!.leftAt).toBeNull();
  });

  it('ends in the issue current column, whatever the history ends in', () => {
    const stretches = statusStretches(CREATED, 9, [
      { columnId: 1, enteredAt: at(1) },
      { columnId: 2, enteredAt: at(3) },
    ]);
    expect(stretches.map((s) => s.columnId)).toEqual([1, 9]);
  });

  it('never steps back before the creation or the previous stretch', () => {
    const stretches = statusStretches(CREATED, 3, [
      { columnId: 1, enteredAt: at(1, 0) },
      { columnId: 2, enteredAt: '2024-12-01T00:00:00.000Z' },
      { columnId: 3, enteredAt: 'not a date' },
    ]);
    expect(stretches.map((s) => s.enteredAt)).toEqual([CREATED, CREATED]);
    expect(stretches.map((s) => s.columnId)).toEqual([1, 3]);
  });
});
