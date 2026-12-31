import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { LabelsImportPlan } from '../../utils/labelsTransfer';
import common from '../../../../../messages/en/common.json';
import settings from '../../../../../messages/en/settings.json';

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
let sent: { path: string; name: string; groupId?: number | null }[];
let failName: string | null;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  sent = [];
  failName = null;
  for (const name of fromWindow) {
    const value = dom.window[name];
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: isMethod ? (value as (...args: unknown[]) => unknown).bind(dom.window) : value,
    });
  }
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
        const body = JSON.parse(String(init?.body)) as {
          name: string;
          groupId?: number | null;
        };
        sent.push({ path, name: body.name, groupId: body.groupId });
        if (body.name === failName) {
          return Response.json({ error: 'Name is taken' }, { status: 409 });
        }
        return Response.json({ id: 40 + sent.length, name: body.name });
      },
    },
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

const plan: LabelsImportPlan = {
  groups: [{ name: 'Area', color: '#111111', action: 'create' }],
  labels: [
    { name: 'Backend', color: '#222222', group: 'Area', action: 'create' },
    { name: 'Frontend', color: '#333333', group: 'Area', action: 'create' },
  ],
};

async function clickApply() {
  const button = [...document.querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('Apply'),
  )!;
  await act(async () => {
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

it('sends only what a failed Apply left out, into the group it created', async () => {
  const { default: LabelsImportDialog } = await import('./LabelsImportDialog');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  let closed = false;
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
          <LabelsImportDialog
            projectKey="ops.MKT"
            plan={plan}
            existingGroups={[]}
            onClose={() => (closed = true)}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });

  failName = 'Frontend';
  await clickApply();
  assert.deepEqual(sent, [
    { path: '/projects/ops.MKT/label-groups', name: 'Area', groupId: undefined },
    { path: '/projects/ops.MKT/labels', name: 'Backend', groupId: 41 },
    { path: '/projects/ops.MKT/labels', name: 'Frontend', groupId: 41 },
  ]);
  assert.equal(closed, false);
  assert.ok(document.body.textContent?.includes(settings.transfer.actions.applied));

  failName = null;
  sent = [];
  await clickApply();
  assert.deepEqual(sent, [{ path: '/projects/ops.MKT/labels', name: 'Frontend', groupId: 41 }]);
  assert.ok(closed);
});
