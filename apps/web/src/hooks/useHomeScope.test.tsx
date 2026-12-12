import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { qk } from '@/services/queryKeys';
import { useHomeScope, type HomeScopeList, type HomeScopeState } from './useHomeScope';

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

function Probe({ name, list }: { name: string; list: HomeScopeList }) {
  seen[name] = useHomeScope('u1', list);
  return null;
}

function tree(probes: ReactNode) {
  return (
    <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
      <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
        <QueryClientProvider client={client}>{probes}</QueryClientProvider>
      </NextIntlClientProvider>
    </PathParamsContext.Provider>
  );
}

const probes = (
  <>
    <Probe name="page" list="runs" />
    <Probe name="panel" list="runs" />
    <Probe name="inbox" list="inbox" />
  </>
);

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
  await act(async () => root.render(tree(probes)));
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
    assert.deepEqual(JSON.parse(localStorage.getItem('home:u1:runs-scope:3')!).teamIds, [7]);

    act(() => seen.panel.clear());
    assert.deepEqual(seen.page.scope.teamIds, []);
  });

  it('keeps the scope of each list apart', () => {
    act(() => seen.inbox.only('projectIds', 5));

    assert.deepEqual(seen.inbox.scope.projectIds, [5]);
    assert.deepEqual(seen.page.scope.projectIds, []);
    assert.equal(localStorage.getItem('home:u1:runs-scope:3'), null);
  });

  it('starts a list with no scope of its own from the scope all lists shared', async () => {
    localStorage.setItem('home:u1:scope:3', JSON.stringify({ teamIds: [9] }));
    act(() => seen.inbox.only('projectIds', 5));

    await act(async () =>
      root.render(
        tree(
          <>
            {probes}
            <Probe name="notes" list="notes" />
          </>,
        ),
      ),
    );

    assert.deepEqual(seen.notes.scope.teamIds, [9]);
    assert.deepEqual(seen.inbox.scope.projectIds, [5]);
  });
});
