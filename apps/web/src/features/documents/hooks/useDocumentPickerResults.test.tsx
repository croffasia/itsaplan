import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { DocumentPickerSource } from './useDocumentPickerResults';

// Under Home, the picker links pages to an initiative, so it asks only for the pages the person
// may link: a page they only read would be refused.
const globals = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let requests: URL[];

// Loaded once the window holds the api origin, which the api client reads when first imported.
async function probe() {
  const { useDocumentPickerResults } = await import('./useDocumentPickerResults');
  return function Probe({ source }: { source: DocumentPickerSource }) {
    useDocumentPickerResults(source, '');
    return null;
  };
}

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  requests = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        requests.push(new URL(String(input), 'http://api.test'));
        return Response.json([]);
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useDocumentPickerResults', () => {
  it('asks Home for the pages an initiative can link', async () => {
    const Probe = await probe();
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe source={{ kind: 'workspace', id: 1, projectIds: [2] }} />
        </QueryClientProvider>,
      ),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    const search = requests.filter((url) =>
      url.pathname.endsWith('/workspaces/1/documents/search'),
    );
    assert.equal(search.length, 1);
    assert.equal(search[0]!.searchParams.get('linkable'), 'true');
    assert.equal(search[0]!.searchParams.get('projects'), '2');
  });
});
