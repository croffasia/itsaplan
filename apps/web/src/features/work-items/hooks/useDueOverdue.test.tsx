import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { it } from 'node:test';
import { act, memo } from 'react';
import { JSDOM } from 'jsdom';
import { setDisplayTimezone } from '@/utils/dates';
import { useDueOverdue } from './useDueOverdue';

const setSystemTime = createRequire(import.meta.url)('bun:test').setSystemTime as (
  now?: Date,
) => void;

const Mark = memo(function Mark({ dueDate }: { dueDate: string }) {
  return <span>{useDueOverdue(dueDate, 'started') ? 'overdue' : 'on time'}</span>;
});

it('updates a memoized card when the account time zone loads', async () => {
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
  const mark = () => document.querySelector('span')?.textContent;
  try {
    setSystemTime(new Date('2026-12-30T00:30:00Z'));
    setDisplayTimezone('Europe/Kyiv');
    await act(async () => root.render(<Mark dueDate="2026-12-29" />));
    assert.equal(mark(), 'overdue');
    act(() => setDisplayTimezone('America/New_York'));
    assert.equal(mark(), 'on time');
  } finally {
    await act(async () => root.unmount());
    setSystemTime();
    setDisplayTimezone('');
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
