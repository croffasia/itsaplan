import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { Label } from '@/lib/api/endpoints/labels';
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
let paths: string[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/',
    pretendToBeVisual: true,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  paths = [];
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
      value: async (input: string | URL | Request) => {
        paths.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
        return Response.json({ total: 1, archived: 1 });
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

const label = { id: 5, projectId: 1, groupId: null, name: 'Urgent', color: '#111111' } as Label;

// The count arrives after a fetch: wait for its message, not for a fixed time.
async function waitForText(text: string) {
  for (let i = 0; i < 50 && !(document.body.textContent ?? '').includes(text); i++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

it('counts the archived issues the delete takes the label off', async () => {
  const { SettingsLabelDeleteDialog } = await import('./SettingsLabelDeleteDialogs');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <NextIntlClientProvider locale="en" messages={{ common, settings }} timeZone="UTC">
          <SettingsLabelDeleteDialog
            projectKey="ops.MKT"
            label={label}
            onClose={() => {}}
            onConfirm={async () => {}}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  await waitForText('Urgent is on 1 issue and will be removed from it.');

  assert.deepEqual(paths, ['/projects/ops.MKT/labels/5/issue-count']);
  const text = document.body.textContent ?? '';
  assert.ok(text.includes('Urgent is on 1 issue and will be removed from it.'), text);
});
