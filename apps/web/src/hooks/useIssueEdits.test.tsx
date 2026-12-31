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
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let sent: unknown[];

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
  // The server has not answered yet when the second pick is made.
  globalThis.fetch = (async (_input, init) => {
    if (init?.method === 'PATCH') sent.push(JSON.parse(String(init.body)));
    return new Promise<Response>(() => {});
  }) as typeof fetch;
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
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

describe('useIssueEdits', () => {
  it('keeps the first label when a second is picked before the issue refetches', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(qk.issue(7), { id: 7, labelIds: [1] } as unknown as IssueDetail);
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe />
        </QueryClientProvider>,
      ),
    );

    await act(async () => edits.toggleLabel(2));
    await act(async () => edits.toggleLabel(3));
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

    assert.deepEqual(sent, [{ labelIds: [1, 2] }, { labelIds: [1, 2, 3] }]);
    assert.equal(document.querySelector('span')!.textContent, '1,2,3');
  });
});
