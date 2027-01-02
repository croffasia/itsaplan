import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act, type ReactNode } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { AgentSchedule } from '@/lib/api/endpoints/agentSchedules';
import { SyncProvider } from '@/context/syncContext';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import issue from '../../../../../messages/en/issue.json';
import settings from '../../../../../messages/en/settings.json';

// What the components read from the browser.
const fromWindow = [
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'NodeFilter',
  'Event',
  'CustomEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;
const globals = ['window', ...fromWindow, 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  for (const name of fromWindow) {
    const value = dom.window[name];
    // Functions such as getComputedStyle need the window as `this`; classes stay as they are.
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    fetch: { configurable: true, value: () => new Promise(() => {}) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
});

afterEach(async () => {
  act(() => root.unmount());
  // The query client tells its readers on a timer, which needs the window.
  await new Promise((resolve) => setTimeout(resolve, 20));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const schedule = {
  id: 1,
  name: 'Review',
  type: 'status',
  cron: null,
  status: 'active',
  supported: true,
  canTrigger: true,
  nextRunAt: null,
  delaySec: 0,
  pendingRuns: 120,
} as unknown as AgentSchedule;

async function mount() {
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
}

async function render(node: ReactNode, client = new QueryClient()) {
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, issue, settings }} timeZone="UTC">
          <SyncProvider>{node}</SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
}

async function stopAllCount(pendingRuns: number) {
  const { SettingsScheduleRunsSheet } = await import('./SettingsScheduleRunsSheet');
  const client = new QueryClient();
  const run = {
    status: 'pending',
    executionState: 'queued',
    startedAt: null,
    trigger: 'status',
    createdAt: '2026-03-04T09:00:00.000Z',
  };
  client.setQueryData(qk.agentScheduleRuns('MKT', 1), [
    { ...run, id: 1 },
    { ...run, id: 2 },
  ]);
  await mount();
  await render(
    <SettingsScheduleRunsSheet
      projectKey="MKT"
      schedule={{ ...schedule, pendingRuns }}
      canEdit
      columnName="Doing"
      onClose={() => {}}
    />,
    client,
  );
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('Stop all pending'),
  );
  return button?.querySelector('sup')?.textContent;
}

it('counts on "Stop all pending" every run it cancels, past the ones listed', async () => {
  assert.equal(await stopAllCount(120), '120');
});

it('counts the queued runs the sheet lists when the schedule list has not counted them yet', async () => {
  assert.equal(await stopAllCount(0), '2');
});

it('follows the list while the runs of a schedule are open', async () => {
  const { useHistorySchedule } = await import('../../hooks/useHistorySchedule');
  let open: (schedule: AgentSchedule) => void = () => {};
  function Probe({ items }: { items: AgentSchedule[] }) {
    const [opened, setOpened] = useHistorySchedule(items);
    open = setOpened;
    return <p>{opened?.pendingRuns}</p>;
  }
  const client = new QueryClient();
  await mount();
  await render(<Probe items={[schedule]} />, client);
  await act(async () => open(schedule));
  assert.equal(document.body.textContent, '120');
  await render(<Probe items={[{ ...schedule, pendingRuns: 3 }]} />, client);
  assert.equal(document.body.textContent, '3');
});
