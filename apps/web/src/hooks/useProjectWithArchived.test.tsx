import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import { useProjectWithArchived } from './useProjectWithArchived';

const replacedGlobals = ['window', 'document', 'navigator', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'];
let saved: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let client: QueryClient;
let reads: string[];
let shown: ProjectDetail | null;

const projectOf = (ref: string, issueIds: number[]) =>
  ({ project: { ref }, issues: issueIds.map((id) => ({ id })) }) as unknown as ProjectDetail;

const ARCHIVED: Record<string, { id: number }[]> = {
  MKT: [{ id: 2 }, { id: 3 }],
  WEB: [{ id: 9 }],
};

function View({ project, enabled }: { project: ProjectDetail; enabled: boolean }) {
  shown = useProjectWithArchived(project, enabled);
  return null;
}

beforeEach(() => {
  const { window } = new JSDOM('<div id="root"></div>', { url: 'http://web.test/' });
  saved = new Map(replacedGlobals.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  reads = [];
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    fetch: async (input: string) => {
      const { pathname } = new URL(input);
      reads.push(pathname);
      return Response.json(ARCHIVED[/projects\/(\w+)\/issues\/archived$/.exec(pathname)![1]]);
    },
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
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
  for (let i = 0; i < 5; i++) await act(() => new Promise((r) => setTimeout(r, 5)));
}

async function render(project: ProjectDetail, enabled: boolean) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <View project={project} enabled={enabled} />
      </QueryClientProvider>,
    ),
  );
  await settle();
}

const shownIds = () => shown?.issues.map((issue) => issue.id);

describe('useProjectWithArchived', () => {
  it('gives the project itself and reads nothing while off', async () => {
    const project = projectOf('MKT', [1]);
    await render(project, false);
    assert.equal(shown, project);
    assert.deepEqual(reads, []);
  });

  it('adds the archived issues while on, and drops them when turned off', async () => {
    const project = projectOf('MKT', [1]);
    await render(project, true);
    assert.deepEqual(shownIds(), [1, 2, 3]);
    await render(project, false);
    assert.equal(shown, project);
  });

  it('lists an issue once when both lists hold it', async () => {
    await render(projectOf('MKT', [1, 2]), true);
    assert.deepEqual(shownIds(), [1, 2, 3]);
  });

  it('adds those of every project of a board', async () => {
    const board = {
      ...projectOf('', [1, 8]),
      merged: { projects: [projectOf('MKT', [1]), projectOf('WEB', [8])] },
    };
    await render(board, true);
    assert.deepEqual(shownIds(), [1, 8, 2, 3, 9]);
  });

  it('refetches with the board', async () => {
    await render(projectOf('MKT', [1]), true);
    await act(() => client.invalidateQueries({ queryKey: qk.boardIssues('MKT') }));
    await settle();
    assert.equal(reads.length, 2);
  });
});
