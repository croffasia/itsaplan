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
import common from '../../../messages/en/common.json';

// A path under a previous slug, of the workspace or of a team in a legacy path, moves to the
// current one.

const workspace = { id: 1, slug: 'acme', previousSlug: 'acme-old', locked: false };
const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let replaced: string[];
// LegacyRedirect may replace the path again on a later render, always with the same one.
const targets = () => [...new Set(replaced)];
let lists: Record<string, unknown>;
let failing: Set<string>;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  replaced = [];
  // The workspace is stored as the last one opened already, so the route saves nothing.
  lists = { '/workspaces': [workspace], '/account/preferences': { lastWorkspaceId: 1 } };
  failing = new Set();
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        const { pathname } = new URL(String(input));
        if (failing.has(pathname)) return Response.json({ error: 'Unavailable' }, { status: 500 });
        return Response.json(lists[pathname] ?? []);
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

async function renderAt(pathname: string) {
  const { default: WorkspaceRoute } = await import('./WorkspaceRoute');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const router = {
    replace: (path: string) => replaced.push(path),
    push() {},
    refresh() {},
    back() {},
    forward() {},
    prefetch() {},
  };
  const [, workspaceSlug] = pathname.split('/');
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value={pathname}>
          <PathParamsContext.Provider value={{ workspaceSlug }}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider locale="en" messages={{ common }} timeZone="UTC">
                <WorkspaceRoute>page</WorkspaceRoute>
              </NextIntlClientProvider>
            </QueryClientProvider>
          </PathParamsContext.Provider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
  });
  for (let tick = 0; tick < 10; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

it('moves a path under the previous slug of a workspace to its slug', async () => {
  await renderAt('/acme-old/ops/MKT/view/3');

  assert.deepEqual(targets(), ['/acme/ops/MKT/view/3']);
});

it('sends a legacy path under the previous slug of a team on under its workspace', async () => {
  lists['/teams'] = [{ id: 5, ref: 'ops', previousSlug: 'ops-old', workspaceId: 1 }];

  await renderAt('/ops-old/MKT');

  assert.deepEqual(targets(), ['/acme/ops-old/MKT']);
});

it('leaves a path under the current slug in place', async () => {
  await renderAt('/acme/ops/MKT');

  assert.deepEqual(replaced, []);
  assert.equal(document.body.textContent, 'page');
});

it('says a list a legacy path needs could not be loaded instead of loading forever', async () => {
  failing.add('/projects');

  await renderAt('/MKT-42');

  assert.deepEqual(replaced, []);
  assert.ok(document.body.textContent?.includes(common.loadFailed.title));
});
