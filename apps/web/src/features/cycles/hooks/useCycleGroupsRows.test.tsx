import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { CycleGroup } from '@/lib/api/endpoints/cycles';
import { qk } from '@/services/queryKeys';
import { useCycleGroupsRows, type CycleGroupRows } from './useCycleGroupsRows';

const replaced = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'];
const cycle = (id: number) => ({ id }) as CycleGroup['items'][number];
const group: CycleGroup = { key: 'completed', items: [cycle(1), cycle(2)], total: 4 };

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let rows: CycleGroupRows;
let pageReads: string[];

function Harness() {
  [rows] = useCycleGroupsRows({ projectKey: 'ops.RUN' }, { pageSize: 2 }, [group]);
  return null;
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

beforeEach(async () => {
  descriptors = new Map(
    replaced.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  pageReads = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      // The first read of a page fails; reading it again succeeds.
      value: async (input: string | URL | Request) => {
        const page = new URL(String(input)).searchParams.get('page') ?? '1';
        pageReads.push(page);
        if (pageReads.length === 1) return Response.json({ error: 'Unavailable' }, { status: 500 });
        return Response.json([{ key: 'completed', items: [cycle(3), cycle(4)], total: 4 }]);
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('keeps Show more after a failed page, and reads that page again', async () => {
  await act(async () => rows.loadMore());
  await settle();
  assert.deepEqual(pageReads, ['2']);
  assert.equal(rows.hasMore, true);

  await act(async () => rows.loadMore());
  await settle();
  assert.deepEqual(pageReads, ['2', '2']);
  assert.deepEqual(
    rows.items.map((one) => one.id),
    [1, 2, 3, 4],
  );
  assert.equal(rows.hasMore, false);
});

it('reads the next page after a page it shows fails to refresh', async () => {
  let failPageTwo = false;
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (input: string | URL | Request) => {
      const page = new URL(String(input)).searchParams.get('page') ?? '1';
      pageReads.push(page);
      if (page === '2' && failPageTwo) {
        return Response.json({ error: 'Unavailable' }, { status: 500 });
      }
      const items = page === '2' ? [cycle(3), cycle(4)] : [cycle(5), cycle(6)];
      return Response.json([{ key: 'completed', items, total: 6 }]);
    },
  });
  await act(async () => rows.loadMore());
  await settle();
  failPageTwo = true;
  await act(() => client.invalidateQueries({ queryKey: qk.anyCycles }));
  await settle();
  assert.deepEqual(pageReads, ['2', '2']);
  assert.equal(rows.hasMore, true);

  await act(async () => rows.loadMore());
  await settle();
  assert.deepEqual(pageReads, ['2', '2', '3']);
  assert.deepEqual(
    rows.items.map((one) => one.id),
    [1, 2, 3, 4, 5, 6],
  );
  assert.equal(rows.hasMore, false);
});
