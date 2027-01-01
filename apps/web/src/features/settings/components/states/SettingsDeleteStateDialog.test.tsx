import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Column } from '@/lib/api/endpoints/columns';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import common from '../../../../../messages/en/common.json';
import settings from '../../../../../messages/en/settings.json';

// What the dialog reads from the browser.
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
    // The count is seeded; its refetch stays pending, so nothing settles after the test.
    fetch: { configurable: true, value: () => new Promise(() => {}) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function dialogText(schedules: number, total = 0) {
  const { default: SettingsDeleteStateDialog } = await import('./SettingsDeleteStateDialog');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const column = { id: 3, name: 'Doing' } as Column;
  const project = { project: { ref: 'MKT' }, columns: [column] } as unknown as ProjectDetail;
  const client = new QueryClient();
  client.setQueryData(qk.columnIssueCount('MKT', 3), { total, archived: 0, schedules });
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
          <SettingsDeleteStateDialog project={project} column={column} onClose={() => {}} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  return document.body.textContent ?? '';
}

it('says that the schedules of the state are deleted with it', async () => {
  assert.match(await dialogText(2), /2 agent schedules of this state are deleted with it/);
});

it('says it for a state with issues too', async () => {
  assert.match(await dialogText(1, 2), /1 agent schedule of this state is deleted with it/);
});

it('says nothing about schedules for a state without one', async () => {
  const text = await dialogText(0);
  assert.match(text, /Doing has no issues/);
  assert.doesNotMatch(text, /schedule/);
});
