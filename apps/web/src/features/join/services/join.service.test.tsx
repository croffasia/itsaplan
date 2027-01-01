import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';

let root: Root;
let dom: JSDOM;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let sent: string[];
let proceed: ((input: { tokens: string[]; workspaceIds: number[] }) => Promise<void>) | undefined;

beforeEach(async () => {
  descriptors = new Map(
    ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  sent = [];
  dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    sent.push(`${init?.method ?? 'GET'} ${path}`);
    if (path === '/invites/expired/accept') {
      return Response.json({ error: 'This invite has expired' }, { status: 409 });
    }
    if (path === '/join-requests') return Response.json([{ id: 1, workspaceId: 7 }]);
    return Response.json({});
  };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: fetch },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { useJoinStartContinue } = await import('./join.service');
  function Harness() {
    proceed = useJoinStartContinue().mutateAsync;
    return null;
  }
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

afterEach(async () => {
  act(() => root.unmount());
  client.clear();
  // The query client still notifies the failed mutation after the test ends.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('asks the ticked workspaces when an invitation fails after another was accepted', async () => {
  let failure: unknown;
  await act(async () => {
    await proceed!({ tokens: ['live', 'expired'], workspaceIds: [7] }).catch((error) => {
      failure = error;
    });
  });

  assert.deepEqual(
    sent.filter((line) => line.startsWith('POST')),
    ['POST /invites/live/accept', 'POST /invites/expired/accept', 'POST /join-requests'],
  );
  assert.equal((failure as Error | undefined)?.message, 'This invite has expired');
});

it('accepts the invitations after a refused one', async () => {
  await act(async () => {
    await proceed!({ tokens: ['expired', 'live'], workspaceIds: [] }).catch(() => {});
  });

  assert.deepEqual(
    sent.filter((line) => line.startsWith('POST')),
    ['POST /invites/expired/accept', 'POST /invites/live/accept'],
  );
});
