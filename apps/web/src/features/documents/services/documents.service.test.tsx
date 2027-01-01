import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { useSetDocumentAccess } from './documents.service';
import { qk } from '@/services/queryKeys';

let root: Root;
let dom: JSDOM;
let client: QueryClient;
let setAccess: ReturnType<typeof useSetDocumentAccess>;
let descriptors: Map<string, PropertyDescriptor | undefined>;
const saved = { id: 1, version: 2, isPrivate: true, memberIds: [] };

function Harness() {
  setAccess = useSetDocumentAccess('acme.MKT');
  return null;
}

beforeEach(async () => {
  descriptors = new Map(
    ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  dom = new JSDOM('<div id="root"></div>');
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://api.test');
    if (url.pathname === '/documents/1/access' && init?.method === 'POST')
      return Response.json(saved);
    return new Response('{}', { status: 404 });
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: fetch },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('refreshes the public links after a page is closed', async () => {
  client.setQueryData(qk.projectShares('acme.MKT'), { documents: [{ id: 2 }] });
  await act(async () => {
    await setAccess.mutateAsync({ documentId: 1, version: 1, isPrivate: true, memberIds: [] });
  });
  assert.equal(client.getQueryState(qk.projectShares('acme.MKT'))?.isInvalidated, true);
});
