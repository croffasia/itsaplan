import assert from 'node:assert/strict';
import { it } from 'node:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { NextIntlClientProvider } from 'next-intl';
import common from '../../../../messages/en/common.json';
import home from '../../../../messages/en/home.json';
import HomeForYou from './HomeForYou';
import HomeMyIssues from './HomeMyIssues';

async function retry(tab: 'myIssues' | 'forYou', fail: 'issues' | 'mentions') {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://app.test/' });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const calls: string[] = [];
  const dueCursors: (string | null)[] = [];
  const button = (text: string) =>
    Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text);
  const { promise: firstRead, resolve: failRead } = Promise.withResolvers<void>();
  const cursor = (id: number) => ({ ts: '2026-01-01T00:00:00Z', id });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
    fetch: async (input: string | Request) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const issues = url.pathname === '/issues';
      const mentions = url.pathname === '/notifications';
      if (!issues && !mentions) return Response.json([]);
      if (fail === 'mentions' && issues && url.searchParams.has('dueTo')) {
        const after = url.searchParams.get('startingAfter');
        dueCursors.push(after);
        if (after) return Response.json([]);
        return Response.json(
          Array.from({ length: 500 }, (_, i) => ({
            id: i + 1,
            projectRef: 'test.project',
            sequenceNumber: i + 1,
            dueDate: '2020-01-01',
            column: { stateType: 'started', color: 'red' },
          })),
        );
      }
      if (mentions && !url.searchParams.has('cursor')) {
        return Response.json({ items: [], nextCursor: fail === 'mentions' ? cursor(3) : null });
      }
      if (fail === 'issues' ? issues && !url.searchParams.has('cycleEndFrom') : mentions) {
        calls.push(url.href);
        if (calls.length === 1) {
          await firstRead;
          return Response.json({ error: 'unavailable' }, { status: 503 });
        }
      }
      if (mentions && calls.length < 4)
        return Response.json({ items: [], nextCursor: cursor(4 - calls.length) });
      return Response.json(issues ? [] : { items: [], nextCursor: null });
    },
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const root = createRoot(document.getElementById('root')!);
  const props = { userId: 'me', projectIds: [7], onOpenIssue: () => {} };
  async function waitFor(check: () => boolean) {
    for (let i = 0; i < 25 && !check(); i++) {
      await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    }
    assert.ok(check());
  }
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider
            locale="en"
            timeZone="UTC"
            messages={{ common, home, cycles: {}, inbox: { event: {}, types: {} } }}
          >
            {tab === 'myIssues' ? (
              <HomeMyIssues {...props} />
            ) : (
              <HomeForYou {...props} refs={new Map()} />
            )}
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
    await waitFor(() => calls.length > 0);
    // Let the loading state render before the network responds.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    failRead();
    await waitFor(() => !!button(common.loadFailed.retry) || calls.length > 1);
    assert.equal(calls.length, 1);
    if (fail === 'mentions') {
      // A broken mentions endpoint must not block the rest of the due issues.
      const more = button(home.loadMoreIssues);
      assert.ok(more);
      act(() => more.click());
      await waitFor(() => dueCursors.length === 2);
      assert.deepEqual(dueCursors, [null, '500']);
      assert.equal(calls.length, 1);
    }
    const retry = button(common.loadFailed.retry);
    assert.ok(retry);
    assert.ok(!document.body.textContent?.includes(home[tab].empty));
    act(() => retry.click());
    if (fail === 'mentions') {
      await waitFor(() => calls.length === 4);
      assert.deepEqual(
        calls.map((url) => JSON.parse(new URL(url).searchParams.get('cursor')!).id),
        [3, 3, 2, 1],
      );
    } else {
      await waitFor(() => document.body.textContent === home[tab].empty);
      assert.deepEqual(calls, [calls[0], calls[0]]);
    }
  } finally {
    await act(async () => root.unmount());
    client.clear();
    dom.window.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

it('lets My issues retry a failed first page instead of claiming no assignments', () =>
  retry('myIssues', 'issues'));
it('lets For you retry just the failed due list', () => retry('forYou', 'issues'));
it('waits for a retry after a failed page of mentions and then loads the remaining pages', () =>
  retry('forYou', 'mentions'));
