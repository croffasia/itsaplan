import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { useUpdateChecklistItem } from './checklists.service';
import { qk } from '@/services/queryKeys';

let root: Root;
let dom: JSDOM;
let client: QueryClient;
let invalidated: QueryKey[];
let update: ReturnType<typeof useUpdateChecklistItem>['mutateAsync'];
let descriptors: Map<string, PropertyDescriptor | undefined>;

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// React Query tells its observers on the next tick, so the test waits for that inside act.
const send = (patch: { content?: string; done?: boolean }) =>
  act(async () => {
    await update({ issueId: 3, checklistId: 5, itemId: 7, patch });
    await tick();
  });

function Harness() {
  update = useUpdateChecklistItem().mutateAsync;
  return null;
}

beforeEach(async () => {
  descriptors = new Map(
    ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  const fetch = async () => Response.json({ id: 7, content: 'Tag v2', done: false, position: 0 });
  dom = new JSDOM('<div id="root"></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: fetch },
  });
  client = new QueryClient();
  invalidated = [];
  const invalidate = client.invalidateQueries.bind(client);
  client.invalidateQueries = (filters, options) => {
    if (filters?.queryKey) invalidated.push(filters.queryKey);
    return invalidate(filters, options);
  };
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

const feedRefreshed = () => invalidated.some((key) => key.join() === qk.feed(3).join());

it('refreshes the feed after an item gets a new text, not after a box is checked', async () => {
  await send({ done: true });
  assert.equal(feedRefreshed(), false);

  await send({ content: 'Tag v2' });
  assert.equal(feedRefreshed(), true);
});
