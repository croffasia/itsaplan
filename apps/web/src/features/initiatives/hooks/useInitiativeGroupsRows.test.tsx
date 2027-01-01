import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { Initiative, InitiativeGroup } from '@/lib/api/endpoints/initiatives';
import { qk } from '@/services/queryKeys';
import { GROUP_PAGE_SIZE } from '../utils/initiativeFilter';
import { useInitiativeGroupsRows, type InitiativeGroupRows } from './useInitiativeGroupsRows';

const replaced = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'];
const initiative = (id: number) => ({ id }) as Initiative;
const firstPage = Array.from({ length: GROUP_PAGE_SIZE }, (_, i) => initiative(i + 1));
const total = GROUP_PAGE_SIZE + 1;
const group: InitiativeGroup = { key: 'active', items: firstPage, total };

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let rows: InitiativeGroupRows;
let pageReads: string[];

function Harness() {
  [rows] = useInitiativeGroupsRows(
    { kind: 'project', projectKey: 'ops.RUN' },
    'status',
    [group],
    {},
  );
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
        return Response.json({
          items: [initiative(total)],
          total,
          page: 2,
          pageSize: GROUP_PAGE_SIZE,
        });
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
  assert.equal(rows.items.length, total);
  assert.equal(rows.hasMore, false);
});

it('reads the next page after a page it shows fails to refresh', async () => {
  const bigTotal = 2 * GROUP_PAGE_SIZE + 1;
  let failPageTwo = false;
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (input: string | URL | Request) => {
      const page = Number(new URL(String(input)).searchParams.get('page') ?? '1');
      pageReads.push(String(page));
      if (page === 2 && failPageTwo) {
        return Response.json({ error: 'Unavailable' }, { status: 500 });
      }
      const from = (page - 1) * GROUP_PAGE_SIZE + 1;
      const to = Math.min(page * GROUP_PAGE_SIZE, bigTotal);
      const items = Array.from({ length: to - from + 1 }, (_, i) => initiative(from + i));
      return Response.json({ items, total: bigTotal, page, pageSize: GROUP_PAGE_SIZE });
    },
  });
  await act(async () => rows.loadMore());
  await settle();
  failPageTwo = true;
  await act(() => client.invalidateQueries({ queryKey: qk.anyInitiatives }));
  await settle();
  assert.deepEqual(pageReads, ['2', '2']);
  assert.equal(rows.hasMore, true);

  await act(async () => rows.loadMore());
  await settle();
  assert.deepEqual(pageReads, ['2', '2', '3']);
  assert.equal(rows.items.length, bigTotal);
  assert.equal(rows.hasMore, false);
});
