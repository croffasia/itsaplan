import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { ShellCtx, type ShellContext } from '@/context/shellContext';

// The chat on the workspace's Home opens no project, so the provider's label comes from the
// agent's team.

const globals = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let asked: string[];
let label: (key: string) => string;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  asked = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        const path = new URL(String(input)).pathname;
        asked.push(path);
        return Response.json(
          path === '/teams/7/integrations/catalog' ? [{ key: 'openai', label: 'OpenAI' }] : [],
        );
      },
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

it("labels the provider from the agent's team when no project is open", async () => {
  const { useProviderLabel } = await import('./useProviderLabel');
  function Probe() {
    label = useProviderLabel(7);
    return null;
  }
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <ShellCtx.Provider value={{ project: null } as unknown as ShellContext}>
          <Probe />
        </ShellCtx.Provider>
      </QueryClientProvider>,
    );
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  assert.deepEqual(asked, ['/teams/7/integrations/catalog']);
  assert.equal(label('openai'), 'OpenAI');
});
