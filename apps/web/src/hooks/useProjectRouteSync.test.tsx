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
import type { Project } from '@/lib/api/endpoints/projects';

// A project page under the previous slug of its team moves to the team's slug.

const project = {
  id: 1,
  key: 'MKT',
  ref: 'ops.MKT',
  teamId: 5,
  teamRef: 'ops',
  workspaceSlug: 'acme',
  isHidden: false,
} as Project;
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
let lists: Record<string, unknown>;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  replaced = [];
  lists = {
    '/workspaces': [{ id: 1, slug: 'acme', previousSlug: null, locked: false }],
    '/teams': [{ id: 5, ref: 'ops', previousSlug: 'ops-old', workspaceId: 1 }],
    // The project is stored as the last one opened already, so the hook saves nothing.
    '/account/preferences': { lastProjectId: 1 },
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) =>
        Response.json(lists[new URL(String(input)).pathname] ?? []),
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

async function renderAt(pathname: string, projectKey: string) {
  const { useProjectRouteSync } = await import('./useProjectRouteSync');
  const { createRoot } = await import('react-dom/client');
  function Probe() {
    useProjectRouteSync({
      home: false,
      projects: [project],
      projectsLoaded: true,
      projectKey,
      routedAnswered: false,
      routedLocked: false,
    });
    return null;
  }
  root = createRoot(document.getElementById('root')!);
  const router = {
    replace: (path: string) => replaced.push(path),
    push() {},
    refresh() {},
    back() {},
    forward() {},
    prefetch() {},
  };
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <PathnameContext.Provider value={pathname}>
          <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
            <QueryClientProvider client={client}>
              <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
                <Probe />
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

it('moves a project page under the previous slug of its team to the slug', async () => {
  await renderAt('/acme/ops-old/MKT/view/3', 'ops-old.MKT');

  assert.deepEqual([...new Set(replaced)], ['/acme/ops/MKT/view/3']);
});

it('leaves a project page under the slug of its team in place', async () => {
  await renderAt('/acme/ops/MKT/view/3', 'ops.MKT');

  assert.deepEqual(replaced, []);
});
