import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { ShellCtx, type ShellContext } from '@/context/shellContext';
import common from '../../../messages/en/common.json';
import nav from '../../../messages/en/nav.json';
import notes from '../../../messages/en/notes.json';

const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'MutationObserver',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let status: number;
let boardReads: number;

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    MutationObserver: { configurable: true, value: dom.window.MutationObserver },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        if (new URL(String(input)).pathname !== '/projects/ops.MKT/note-boards/5') {
          return Response.json([]);
        }
        boardReads++;
        return status === 200
          ? Response.json({ id: 5, name: 'Plan', canvas: { nodes: [], edges: [] } })
          : Response.json({ error: 'Unavailable' }, { status });
      },
    },
  });
  boardReads = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderBoard() {
  const { default: NoteBoardPage } = await import('./NoteBoardPage');
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const shell = { project: null, focusProject() {} } as unknown as ShellContext;
  const params = { workspaceSlug: 'acme', teamRef: 'ops', projectKey: 'MKT', boardId: '5' };
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value="/acme/ops/MKT/notes/5">
          <PathParamsContext.Provider value={params}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider locale="en" messages={{ common, nav, notes }} timeZone="UTC">
                <ShellCtx.Provider value={shell}>
                  <NoteBoardPage />
                </ShellCtx.Provider>
              </NextIntlClientProvider>
            </QueryClientProvider>
          </PathParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
  });
  await settle();
}

async function settle() {
  for (let tick = 0; tick < 5; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

it('offers a retry when the board cannot be read, instead of saying there is no access', async () => {
  status = 500;

  await renderBoard();

  const text = document.body.textContent ?? '';
  assert.ok(text.includes(common.loadFailed.title));
  assert.ok(!text.includes(notes.noAccess));
});

it('reads the board again when Try again is pressed', async () => {
  status = 500;
  await renderBoard();
  status = 200;

  const retry = Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent === common.loadFailed.retry,
  );
  assert.ok(retry);
  await act(async () => retry.click());
  await settle();

  assert.ok(!document.body.textContent?.includes(common.loadFailed.title));
  assert.equal(boardReads, 2);
});

it('says there is no access when the board is refused', async () => {
  status = 403;

  await renderBoard();

  assert.ok(document.body.textContent?.includes(notes.noAccess));
});
