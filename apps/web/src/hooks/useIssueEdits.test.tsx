import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { IssueDetail } from '@/lib/api/endpoints/issues';
import { useIssueQuery } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import { useIssueEdits } from './useIssueEdits';

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let sent: unknown[];
let answerGets: ((labelIds: number[]) => void)[];
let answerPatches: (() => void)[];

beforeEach(async () => {
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://planner.test' });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  originalFetch = globalThis.fetch;
  sent = [];
  answerGets = [];
  answerPatches = [];
  // The server has not answered a PATCH yet when the next pick is made. A test answers a
  // PATCH or a GET of the issue itself.
  globalThis.fetch = (async (_input, init) => {
    if (init?.method === 'PATCH') {
      sent.push(JSON.parse(String(init.body)));
      return new Promise<Response>((resolve) =>
        answerPatches.push(() => resolve(Response.json({ id: 7 }))),
      );
    }
    return new Promise<Response>((resolve) =>
      answerGets.push((labelIds) => resolve(Response.json({ id: 7, labelIds }))),
    );
  }) as typeof fetch;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  // TanStack Query delivers its notifications on a timer. Every request is settled and the
  // cache cleared while the JSDOM globals are still set, or a late notification throws
  // `window is not defined` once they are restored.
  await act(async () => {
    for (const answer of answerPatches) answer();
    for (const answer of answerGets) answer([]);
    await client.cancelQueries();
    client.clear();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

let edits: ReturnType<typeof useIssueEdits>;

function Probe() {
  const issue = useIssueQuery(7).data ?? null;
  edits = useIssueEdits('MKT', 7, issue);
  return <span>{issue?.labelIds.join(',')}</span>;
}

async function renderIssue(labelIds: number[]) {
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(qk.issue(7), { id: 7, labelIds } as unknown as IssueDetail);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
  return client;
}

describe('useIssueEdits', () => {
  it('keeps the first label when a second is picked before the issue refetches', async () => {
    await renderIssue([1]);

    await act(async () => edits.toggleLabel(2));
    await act(async () => edits.toggleLabel(3));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

    assert.deepEqual(sent, [{ labelIds: [1, 2] }, { labelIds: [1, 2, 3] }]);
    assert.equal(document.querySelector('span')!.textContent, '1,2,3');
  });

  it('keeps a pick when a fetch of the issue started before it answers with the older list', async () => {
    const client = await renderIssue([1, 2]);
    await act(async () => void client.refetchQueries({ queryKey: qk.issue(7) }));
    assert.equal(answerGets.length, 1);

    await act(async () => edits.toggleLabel(3));
    await act(async () => answerGets[0]!([1, 2]));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    assert.equal(document.querySelector('span')!.textContent, '1,2,3');

    await act(async () => edits.toggleLabel(4));
    assert.deepEqual(sent, [{ labelIds: [1, 2, 3] }, { labelIds: [1, 2, 3, 4] }]);
  });

  it('reads the issue back only after the last of two pending picks is saved', async () => {
    await renderIssue([1]);
    await act(async () => edits.toggleLabel(2));
    await act(async () => edits.toggleLabel(3));

    await act(async () => answerPatches[0]!());
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    assert.equal(answerGets.length, 0);
    assert.equal(document.querySelector('span')!.textContent, '1,2,3');

    await act(async () => answerPatches[1]!());
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    assert.equal(answerGets.length, 1);
  });

  it('leaves the cycles of the issue loading when a label is picked', async () => {
    const client = await renderIssue([1]);
    void client.prefetchQuery({
      queryKey: qk.issueCycles(7),
      queryFn: () => new Promise(() => {}),
    });
    assert.equal(client.getQueryState(qk.issueCycles(7))?.fetchStatus, 'fetching');

    await act(async () => edits.toggleLabel(2));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
    assert.equal(client.getQueryState(qk.issueCycles(7))?.fetchStatus, 'fetching');
  });
});
