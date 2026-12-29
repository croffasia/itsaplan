import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { act, useMemo } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { setDisplayTimezone } from '@/utils/dates';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { applyFilters, EMPTY_FILTER_SET, type FilterSet } from '@/utils/filters';
import { useDisplayDay } from './useDisplayDay';
import { useFilterDay } from './useFilterDay';

const setSystemTime = createRequire(import.meta.url)('bun:test').setSystemTime as (
  now?: Date,
) => void;

it('refreshes a saved filter at account midnight, on zone changes and on focus', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const filters: FilterSet = {
    conditions: [{ id: 'created', field: 'created', op: 'before', values: ['2026-03-10'] }],
    and: { conditions: [{ id: 'due', field: 'dueDate', op: 'today', values: [] }] },
  };
  const project = { columns: [] } as unknown as ProjectDetail;
  const issues = [{ dueDate: '2026-03-10', createdAt: '2026-03-10T02:00:00Z' }] as Issue[];
  function View({ set }: { set: FilterSet }) {
    const today = useFilterDay(set);
    const count = useMemo(
      () => applyFilters(issues, set, project, today?.day).length,
      [set, today],
    );
    return <span data-count={count}>{today?.day}</span>;
  }

  let tick = () => {};
  let delay: number | undefined;
  dom.window.setTimeout = (callback, ms) => {
    tick = () => {
      if (typeof callback === 'function') callback();
    };
    delay = ms;
    return 1;
  };
  dom.window.clearTimeout = () => {
    delay = undefined;
  };
  const day = () => document.querySelector('span')?.textContent;
  try {
    // New York's spring change puts midnight 23 hours after the start of this day.
    setSystemTime(new Date('2026-03-08T05:00:00Z'));
    setDisplayTimezone('America/New_York');
    await act(async () => root.render(<View set={filters} />));
    assert.equal(day(), '2026-03-08');
    assert.equal(delay, 23 * 3600000);

    setSystemTime(new Date('2026-03-09T04:00:00Z'));
    act(() => tick());
    assert.equal(day(), '2026-03-09');
    act(() => setDisplayTimezone('America/Los_Angeles'));
    assert.equal(day(), '2026-03-08');
    assert.equal(delay, 3 * 3600000);

    setSystemTime(new Date('2026-03-10T12:00:00Z'));
    act(() => {
      window.dispatchEvent(new dom.window.Event('focus'));
    });
    assert.equal(day(), '2026-03-10');
    // Both zones are on March 10, but the issue was created March 9 only in Los Angeles.
    assert.equal(document.querySelector('span')?.dataset.count, '1');
    act(() => setDisplayTimezone('UTC'));
    assert.equal(day(), '2026-03-10');
    assert.equal(document.querySelector('span')?.dataset.count, '0');

    // Santiago skips 00:00 on this date. The next day starts at 01:00.
    setSystemTime(new Date('2026-09-05T16:00:00Z'));
    act(() => setDisplayTimezone('America/Santiago'));
    assert.equal(delay, 12 * 3600000);
    setSystemTime(new Date('2026-09-06T03:59:50Z'));
    act(() => {
      window.dispatchEvent(new dom.window.Event('focus'));
    });
    assert.equal(day(), '2026-09-05');
    assert.equal(delay, 10_000);
    setSystemTime(new Date('2026-09-06T04:00:00Z'));
    act(() => tick());
    assert.equal(day(), '2026-09-06');

    setSystemTime(new Date('2026-11-01T04:00:00.123Z'));
    act(() => setDisplayTimezone('America/New_York'));
    assert.equal(delay, 25 * 3600000 - 123);

    await act(async () => root.render(<View set={EMPTY_FILTER_SET} />));
    assert.equal(delay, undefined);
    assert.equal(day(), '');
  } finally {
    await act(async () => root.unmount());
    setSystemTime();
    setDisplayTimezone('');
    dom.window.close();
    for (const key of Object.keys(globals)) {
      const descriptor = previous[key];
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

it('waits for the browser to supply the account day', () => {
  function Day() {
    return useDisplayDay()?.day ?? null;
  }
  assert.equal(renderToStaticMarkup(<Day />), '');
});
