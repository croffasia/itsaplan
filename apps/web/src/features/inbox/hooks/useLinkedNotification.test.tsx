import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import {
  AppRouterContext,
  type AppRouterInstance,
} from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathParamsContext,
  PathnameContext,
  SearchParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import type { Notification } from '@/lib/api/endpoints/notifications';
import { qk } from '@/services/queryKeys';
import { useLinkedNotification } from './useLinkedNotification';

const replacedGlobals = ['window', 'document', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'];

let root: Root;
let client: QueryClient;
let saved: Map<string, PropertyDescriptor | undefined>;
let opened: number[];
let replaced: string[];
let asked: URLSearchParams[];

const router = {
  replace: (path: string) => replaced.push(path),
} as unknown as AppRouterInstance;

// The inbox in pages of one notification.
const PAGES = [9, 8, 7];

const open = (n: Notification) => void opened.push(n.id);

function Probe() {
  useLinkedNotification(true, open);
  return null;
}

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

async function follow(link: string) {
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router}>
        <PathnameContext.Provider value="/acme/-/inbox">
          <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
            <SearchParamsContext.Provider value={new URLSearchParams(link)}>
              <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
                <QueryClientProvider client={client}>
                  <Probe />
                </QueryClientProvider>
              </NextIntlClientProvider>
            </SearchParamsContext.Provider>
          </PathParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
  for (let i = 0; i < 50 && replaced.length === 0; i++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  }
}

beforeEach(() => {
  saved = new Map(replacedGlobals.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://web.test/' });
  opened = [];
  replaced = [];
  asked = [];
  setGlobal('window', dom.window);
  setGlobal('document', dom.window.document);
  setGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  setGlobal('fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input), 'http://api.test');
    if (!url.pathname.endsWith('/notifications')) return new Promise(() => {});
    asked.push(url.searchParams);
    const cursor = url.searchParams.get('cursor');
    const at = cursor ? PAGES.indexOf((JSON.parse(cursor) as { id: number }).id) + 1 : 0;
    const more = at + 1 < PAGES.length;
    return Response.json({
      items: [{ id: PAGES[at] }],
      nextCursor: more ? { ts: '2026-01-01', id: PAGES[at] } : null,
    });
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.workspaces, [{ id: 3, slug: 'acme', name: 'Acme', locked: false }]);
  root = createRoot(dom.window.document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

describe('useLinkedNotification', () => {
  it('finds the notification in the whole workspace, on a later page', async () => {
    await follow('notification=8');

    assert.deepEqual(opened, [8]);
    assert.deepEqual(replaced, ['/acme/-/inbox']);
    assert.equal(asked.length, 2);
    assert.equal(asked[0]!.get('workspaceId'), '3');
    assert.equal(asked[0]!.get('includeSnoozed'), 'true');
  });

  it('drops a link to a notification that is gone', async () => {
    await follow('notification=5');

    assert.deepEqual(opened, []);
    assert.deepEqual(replaced, ['/acme/-/inbox']);
    assert.equal(asked.length, 3);
  });

  it('asks for nothing without a link', async () => {
    await follow('');

    assert.deepEqual(asked, []);
    assert.deepEqual(replaced, []);
  });
});
