import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';

// A Home page under the previous slug of a team moves to the team's slug.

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
let moving: boolean[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  replaced = [];
  moving = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) =>
        Response.json(
          new URL(String(input)).pathname === '/teams'
            ? [{ id: 5, ref: 'ops', previousSlug: 'ops-old', workspaceId: 1 }]
            : [],
        ),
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

async function renderAt(pathname: string, teamRef: string) {
  const { useRenamedTeamRedirect } = await import('./useRenamedTeamRedirect');
  const { createRoot } = await import('react-dom/client');
  function Probe() {
    moving.push(useRenamedTeamRedirect(teamRef));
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
          <QueryClientProvider client={client}>
            <Probe />
          </QueryClientProvider>
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
  });
  for (let tick = 0; tick < 10; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

it('moves a team Docs page under the previous slug of the team to the slug', async () => {
  await renderAt('/acme/-/docs/team/ops-old/12', 'ops-old');

  assert.deepEqual([...new Set(replaced)], ['/acme/-/docs/team/ops/12']);
  assert.equal(moving.at(-1), true);
});

it('moves a page that names the team in a project ref', async () => {
  await renderAt('/acme/-/notes/ops-old.MKT/5', 'ops-old.MKT');

  assert.deepEqual([...new Set(replaced)], ['/acme/-/notes/ops.MKT/5']);
});

it('leaves a page under the slug of the team in place', async () => {
  await renderAt('/acme/-/cycles/velocity/ops', 'ops');

  assert.deepEqual(replaced, []);
  assert.equal(moving.at(-1), false);
});
