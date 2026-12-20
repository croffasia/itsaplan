import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { SyncProvider } from '@/context/syncContext';
import { useProjectsWorkItems } from '@/hooks/useProjectsWorkItems';
import { qk } from '@/services/queryKeys';
import { WorkItemsLiveRefresh } from './WorkItemsLiveRefresh';

const replacedGlobals = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'];
let saved: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let client: QueryClient;
let revision: string;
let boardReads: number;
let cycleReads: number;
let status: number;

function Board() {
  const { projects } = useProjectsWorkItems({ refs: ['MKT'] }, true);
  useQuery({ queryKey: qk.cycle(1), queryFn: () => ++cycleReads });
  const project = projects?.[0];
  if (!project) return null;
  return (
    <>
      <WorkItemsLiveRefresh project={project} />
      {project.issues[0]?.title}
    </>
  );
}

async function response(input: string) {
  const { pathname } = new URL(input);
  if (pathname.endsWith('/work-items')) {
    return Response.json([
      {
        project: { id: 1, ref: 'MKT' },
        issues: [{ title: 'Original' }],
        boardRev: '1',
        plannedCycles: [],
      },
    ]);
  }
  if (pathname.endsWith('/sync/rev')) return Response.json({ revs: { 'board:1': revision } });
  assert.ok(pathname.endsWith('/issues/board'));
  boardReads++;
  return Response.json({ issues: [{ title: 'Edited' }], boardRev: revision }, { status });
}

beforeEach(() => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'http://web.test/' });
  saved = new Map(replacedGlobals.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    fetch: response,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  revision = '2';
  status = 200;
  boardReads = cycleReads = 0;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } });
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  window.close();
  for (const [name, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

async function settle() {
  for (let i = 0; i < 10; i++) await act(() => new Promise((r) => setTimeout(r, 5)));
}

async function open() {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <SyncProvider>
          <Board />
        </SyncProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

async function poll() {
  await act(() => client.invalidateQueries({ queryKey: ['sync', 'rev'] }));
  await settle();
}

describe('WorkItemsLiveRefresh', () => {
  it('shows an edit made between the board load and the first poll without a second edit', async () => {
    await open();
    assert.equal(document.body.textContent, 'Edited');
    assert.equal(cycleReads, 2);
    await poll();
    assert.equal(boardReads, 1);
  });

  it('waits for a fresh poll when the cache holds an older revision', async () => {
    revision = '1';
    client.setQueryData(['sync', 'rev', ['board:1']], { revs: { 'board:1': '0' } });
    await open();
    assert.equal(boardReads, 0);
  });

  it('catches a late board response even if the next poll repeats the same value', async () => {
    await open();
    assert.equal(boardReads, 1);
    await act(async () => {
      client.setQueryData(qk.boardIssues('MKT'), {
        issues: [{ title: 'Original' }],
        boardRev: '1',
      });
    });
    await settle();
    assert.equal(document.body.textContent, 'Original');
    await poll();
    assert.equal(document.body.textContent, 'Edited');
    assert.equal(boardReads, 2);
  });

  it('retries a missed edit on the next poll after a temporary failure', async () => {
    status = 503;
    await open();
    assert.equal(document.body.textContent, 'Original');
    assert.equal(boardReads, 1);
    status = 200;
    await poll();
    assert.equal(document.body.textContent, 'Edited');
  });

  it('refreshes cycle progress even when the cards have already caught up', async () => {
    revision = '1';
    await open();
    assert.equal(boardReads, 0);
    revision = '2';
    await act(() => client.invalidateQueries({ queryKey: qk.boardIssues('MKT') }));
    await settle();
    await poll();
    assert.equal(boardReads, 1);
    assert.equal(cycleReads, 2);
  });
});
