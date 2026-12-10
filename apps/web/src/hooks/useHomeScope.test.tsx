import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { qk } from '@/services/queryKeys';
import { useHomeScope, type HomeScopeState } from './useHomeScope';

const replacedGlobals = [
  'window',
  'document',
  'localStorage',
  'CustomEvent',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
];

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let saved: Map<string, PropertyDescriptor | undefined>;
const seen: Record<string, HomeScopeState> = {};

function Probe({ name }: { name: string }) {
  seen[name] = useHomeScope('u1');
  return null;
}

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

beforeEach(async () => {
  saved = new Map(replacedGlobals.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://web.test/' });
  setGlobal('window', dom.window);
  setGlobal('document', dom.window.document);
  setGlobal('localStorage', dom.window.localStorage);
  setGlobal('CustomEvent', dom.window.CustomEvent);
  setGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // The teams and projects never arrive, so the scope is kept as picked.
  setGlobal('fetch', () => new Promise(() => {}));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.workspaces, [{ id: 3, slug: 'acme', name: 'Acme', locked: false }]);
  root = createRoot(dom.window.document.getElementById('root')!);
  await act(async () =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
          <QueryClientProvider client={client}>
            <Probe name="page" />
            <Probe name="panel" />
          </QueryClientProvider>
        </NextIntlClientProvider>
      </PathParamsContext.Provider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

describe('useHomeScope', () => {
  it('moves every reader in the window to a scope picked in one of them', () => {
    act(() => seen.page.toggle('teamIds', 7));
    assert.deepEqual(seen.panel.scope.teamIds, [7]);
    assert.deepEqual(JSON.parse(localStorage.getItem('home:u1:scope:3')!).teamIds, [7]);

    act(() => seen.panel.clear());
    assert.deepEqual(seen.page.scope.teamIds, []);
  });
});
