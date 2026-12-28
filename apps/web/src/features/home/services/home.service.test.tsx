import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { useMyDueIssuesQuery } from './home.service';

it('loads more Home issues on demand, keeps the filters and deduplicates edits', async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const requests: URLSearchParams[] = [];
  const page = Array.from({ length: 500 }, (_, i) => ({ id: i + 1 }));
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (url: string) => {
      const params = new URL(url).searchParams;
      requests.push(params);
      if (params.get('startingAfter') === '500') {
        page[499] = { id: 501 };
        return Response.json({ error: 'Invalid startingAfter issue ID' }, { status: 400 });
      }
      if (requests.length === 4) return Response.json({ error: 'Unavailable' }, { status: 503 });
      return Response.json(params.has('startingAfter') ? [{ id: 1 }, { id: 502 }] : page);
    },
  };
  const previous = Object.keys(globals).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  let query!: ReturnType<typeof useMyDueIssuesQuery>;
  function List() {
    query = useMyDueIssuesQuery('me', [7, 15], '2026-12-31');
    return null;
  }
  const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <List />
        </QueryClientProvider>,
      ),
    );
    await settle();
    assert.equal(requests.length, 1);
    assert.equal(query.data?.length, 500);
    assert.equal(query.hasNextPage, true);
    await act(query.loadMore);
    await settle();
    // The last issue was removed. Rebuild from the first page, then use its new cursor.
    assert.equal(requests.length, 3);
    assert.equal(requests[1]!.get('startingAfter'), '500');
    assert.deepEqual(requests[2]!.toString(), requests[0]!.toString());
    assert.equal(query.data?.at(-1)?.id, 501);
    await act(query.loadMore);
    await settle();
    assert.equal(query.isFetchNextPageError, true);
    assert.equal(query.data?.length, 500);
    await act(query.loadMore);
    await settle();
    assert.equal(query.isFetchNextPageError, false);
    assert.equal(requests.length, 5);
    assert.equal(requests[3]!.toString(), requests[4]!.toString());
    const expected = new URLSearchParams(requests[0]);
    expected.set('startingAfter', '501');
    assert.deepEqual(Object.fromEntries(requests[3]!), Object.fromEntries(expected));
    assert.equal(query.data?.length, 501);
    assert.equal(query.data?.at(-1)?.id, 502);
    assert.equal(query.hasNextPage, false);
  } finally {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    for (const [key, desc] of previous) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
