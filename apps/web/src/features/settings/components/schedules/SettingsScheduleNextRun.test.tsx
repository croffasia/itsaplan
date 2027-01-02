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
const globals = ['window', ...fromWindow, 'IS_REACT_ACT_ENVIRONMENT'] as const;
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

const paused = {
  id: 1,
  name: 'Digest',
  agentName: 'Bot',
  type: 'cron',
  cron: '0 9 * * *',
  prompt: '',
  status: 'paused',
  supported: true,
  nextRunAt: '2026-03-04T09:00:00.000Z',
  lastRunStatus: null,
  delaySec: 0,
  pendingRuns: 0,
} as unknown as AgentSchedule;

async function textOf(node: ReactNode) {
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const client = new QueryClient();
  client.setQueryData(qk.agentScheduleRuns('MKT', 1), []);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, issue, settings }} timeZone="UTC">
          <SyncProvider>{node}</SyncProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  return document.body.textContent ?? '';
}

async function rowText(schedule: AgentSchedule) {
  const { SettingsScheduleRow } = await import('./SettingsScheduleRow');
  const { TooltipProvider } = await import('@/components/ui/tooltip');
  const noop = () => {};
  return textOf(
    <TooltipProvider>
      <table>
        <tbody>
          <SettingsScheduleRow
            schedule={schedule}
            home={false}
            project={undefined}
            can={() => false}
            columnName={null}
            running={false}
            onToggle={noop}
            onRun={noop}
            onCancelPending={noop}
            onHistory={noop}
            onEdit={noop}
            onDelete={noop}
          />
        </tbody>
      </table>
    </TooltipProvider>,
  );
}

async function sheetText(schedule: AgentSchedule) {
  const { SettingsScheduleRunsSheet } = await import('./SettingsScheduleRunsSheet');
  return textOf(
    <SettingsScheduleRunsSheet
      projectKey="MKT"
      schedule={schedule}
      canEdit={false}
      columnName={null}
      onClose={() => {}}
    />,
  );
}

it('shows no next run in the row of a paused cron schedule', async () => {
  assert.doesNotMatch(await rowText(paused), /2026/);
});

it('shows the next run in the row of an active cron schedule', async () => {
  assert.match(await rowText({ ...paused, status: 'active' }), /Mar 4, 2026/);
});

it('shows no next run in the sheet of a paused cron schedule', async () => {
  assert.doesNotMatch(await sheetText(paused), /Next run/);
});

it('shows an unsupported schedule as paused in the sheet, with no next run', async () => {
  const text = await sheetText({ ...paused, status: 'active', supported: false });
  assert.match(text, /Paused/);
  assert.doesNotMatch(text, /Active|Next run/);
});
