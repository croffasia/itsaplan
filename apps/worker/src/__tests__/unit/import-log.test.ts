import { describe, expect, it } from 'bun:test';
import { ImportLogBuffer, describeCounts } from '../../import-log';

describe('ImportLogBuffer', () => {
  it('counts a line written again at its level and hands the lines over once', () => {
    const log = new ImportLogBuffer();
    log.info('Reading Board');
    log.warn('A time entry was left out');
    log.warn('A time entry was left out');
    log.error('A time entry was left out');

    expect(log.drain()).toEqual([
      { level: 'info', message: 'Reading Board', count: 1, once: false },
      { level: 'warn', message: 'A time entry was left out', count: 2, once: false },
      { level: 'error', message: 'A time entry was left out', count: 1, once: false },
    ]);
    expect(log.drain()).toEqual([]);
  });

  it('cuts a long line to the length it is stored at before counting it', () => {
    const log = new ImportLogBuffer();
    log.warn(`${'x'.repeat(3000)}a`);
    log.warn(`${'x'.repeat(3000)}b`);

    expect(log.drain()).toEqual([
      { level: 'warn', message: `${'x'.repeat(1999)}…`, count: 2, once: false },
    ]);
  });

  it('keeps a line written once at a count of 1', () => {
    const log = new ImportLogBuffer();
    log.warn('Boards were left out', { once: true });
    log.warn('Boards were left out', { once: true });

    expect(log.drain()).toEqual([
      { level: 'warn', message: 'Boards were left out', count: 1, once: true },
    ]);
  });
});

describe('describeCounts', () => {
  it('names each kind in the singular or the plural', () => {
    expect(
      describeCounts([
        ['issue', 1],
        ['state', 3],
        ['cycle', 0],
        ['worklog', 2],
      ]),
    ).toBe('1 issue, 3 columns, 0 cycles, 2 time entries');
  });
});
