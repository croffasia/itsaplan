import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { PathParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { setDisplayTimezone } from '@/utils/dates';
import { SyncProvider } from '@/context/syncContext';
import type { TeamReleases, ReleaseDetail } from '@/lib/api/endpoints/releases';
import common from '../../../messages/en/common.json';
import issue from '../../../messages/en/issue.json';
import initiatives from '../../../messages/en/initiatives.json';
import nav from '../../../messages/en/nav.json';
import releases from '../../../messages/en/releases.json';

const keys = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'CustomEvent',
  'HTMLFormElement',
  'HTMLSelectElement',
  'HTMLInputElement',
  'SVGElement',
  'Event',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
];
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let patches: unknown[];

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  Object.defineProperty(dom.window, 'matchMedia', {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  originals = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  for (const key of keys) {
    if (key in dom.window)
      Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] });
  }
  Object.defineProperties(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
  });
  patches = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [key, desc] of originals) {
    if (desc) Object.defineProperty(globalThis, key, desc);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function waitFor(condition: () => boolean) {
  for (let i = 0; i < 60 && !condition(); i++) {
    await act(async () => new Promise((resolve) => setTimeout(resolve, 10)));
  }
  assert.ok(condition(), document.body.textContent ?? '');
}

async function render(
  canManage: boolean,
  stage: ReleaseDetail['stage'] = 'planning',
  editDuringLoad = false,
  dueDate: string | null = null,
) {
  const summary = {
    id: 5,
    name: 'May release',
    stage,
    leadUserId: null,
    targetDate: null,
    version: 3,
  };
  const data: ReleaseDetail = {
    ...summary,
    boardRevs: { 'board:1': '1' },
    issues: [
      {
        id: 9,
        title: 'Ship API',
        projectRef: 'ops.API',
        projectId: 1,
        projectName: 'Backend',
        cycleId: null,
        cycleName: null,
        components: ['API'],
        identifier: 'API-12',
        status: 'Done',
        done: true,
        canceled: false,
      },
    ],
    changes: [],
    steps: [
      {
        id: 4,
        title: 'Smoke test',
        ownerUserId: null,
        requiredBefore: 'qa',
        dueDate,
        done: stage !== 'planning',
      },
    ],
  };
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (url: string, init: RequestInit) => {
      const path = new URL(url).pathname;
      if (path === '/sync/rev') {
        const scopes = new URL(url).searchParams.get('scopes')!.split(',');
        const revs = Object.fromEntries(
          scopes.map((scope) => [scope, data.boardRevs[scope] ?? '1']),
        );
        return Response.json({ revs });
      }
      if (path === '/teams/2/releases')
        return Response.json({ canManage, releases: [summary], members: [] });
      if (path === '/teams/2/releases/candidates') {
        const releaseId = new URL(url).searchParams.get('releaseId');
        return Response.json(
          releaseId === '5' ? [{ ...data.issues[0], id: 10, title: 'Deploy app' }] : [],
        );
      }
      assert.equal(path, '/teams/2/releases/5');
      if (init.method === 'PATCH') {
        patches.push(JSON.parse(String(init.body)));
        data.steps[0].done = true;
        data.version++;
        return Response.json({ ...summary, version: data.version });
      }
      const response = Response.json(data);
      if (editDuringLoad) {
        data.boardRevs['board:1'] = '2';
        data.issues[0].title = 'Reopened';
        data.issues[0].status = 'Todo';
        data.issues[0].done = false;
      }
      return response;
    },
  });
  const { default: ReleasesPage } = await import('./ReleasesPage');
  await act(async () =>
    root.render(
      <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
        <QueryClientProvider client={client}>
          <SyncProvider>
            <NextIntlClientProvider
              locale="en"
              timeZone="UTC"
              messages={{ common, issue, initiatives, nav, releases }}
              onError={(e) => {
                throw e;
              }}
            >
              <ReleasesPage teamId={2} />
            </NextIntlClientProvider>
          </SyncProvider>
        </QueryClientProvider>
      </PathParamsContext.Provider>,
    ),
  );
  await waitFor(() => !!document.querySelector('article'));
}

const advance = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === 'Move to QA');

it('refreshes progress when an issue reopens during the first load', async () => {
  await render(false, 'planning', true);
  await waitFor(() => !!document.body.textContent?.includes('Reopened'));
  assert.ok(document.querySelector('article section header')?.textContent?.includes('0/1'));
});

it('updates the overdue mark when the account time zone changes', async () => {
  const setSystemTime = createRequire(import.meta.url)('bun:test').setSystemTime as (
    now?: Date,
  ) => void;
  try {
    setSystemTime(new Date('2026-12-31T12:00:00Z'));
    setDisplayTimezone('Pacific/Pago_Pago');
    await render(false, 'planning', false, '2026-12-31');
    const mark = document.querySelector('time');
    assert.ok(mark);
    assert.equal(mark.classList.contains('text-destructive-text'), false);
    act(() => setDisplayTimezone('Pacific/Kiritimati'));
    assert.equal(mark.classList.contains('text-destructive-text'), true);
  } finally {
    setSystemTime();
    act(() => setDisplayTimezone(''));
  }
});

it('keeps the QA gate closed until the checklist change is saved and refetched', async () => {
  await render(true);
  assert.equal(advance()?.disabled, true);
  await act(async () => document.querySelector<HTMLElement>('[role="checkbox"]')!.click());
  await waitFor(() => advance()?.disabled === false);
  assert.deepEqual(patches, [{ action: 'check', version: 3, stepId: 4, done: true }]);
});

it('lets a reader open the issue in its project without showing release controls', async () => {
  await render(false);
  assert.equal(document.querySelector('article a')?.getAttribute('href'), '/acme/ops/issue/API-12');
  assert.ok(document.body.textContent?.includes(releases.readOnly));
  assert.equal(advance(), undefined);
  assert.equal(document.querySelector('button[role="checkbox"]'), null);
  assert.equal(document.querySelector('[aria-label="Edit release"]'), null);
});

it('keeps a shipped plan read-only for managers too', async () => {
  await render(true, 'released');
  assert.equal(document.querySelector('[aria-current="step"]')?.textContent, 'Released');
  assert.equal(document.querySelector('[aria-label="Edit release"]'), null);
  assert.equal(document.querySelector('button[role="checkbox"]'), null);
  assert.ok(!document.body.textContent?.includes(releases.addStep));
});

it('keeps an open draft on its release and stops a stale save after a live update', async () => {
  await render(true);
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[aria-label="Edit release"]')!.click(),
  );
  const name = document.querySelector<HTMLInputElement>('#release-name')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      name,
      'My draft',
    );
    name.dispatchEvent(new Event('input', { bubbles: true }));
  });
  client.setQueryData<TeamReleases>(
    ['releases', 2],
    (team) =>
      team && {
        ...team,
        releases: [{ ...team.releases[0], id: 6, name: 'New release' }, ...team.releases],
      },
  );
  await waitFor(() => client.getQueryData<TeamReleases>(['releases', 2])?.releases.length === 2);
  client.setQueryData<ReleaseDetail>(
    ['releases', 2, 5],
    (data) => data && { ...data, version: 4, name: 'Changed' },
  );
  await waitFor(() => document.querySelector('[role="alert"]')?.textContent === releases.stale);
  assert.equal(document.querySelector<HTMLInputElement>('#release-name')?.value, 'My draft');
  assert.equal(
    document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')?.disabled,
    true,
  );
  assert.deepEqual(patches, []);
});

it('keeps a form during an outage and hides the release if access is revoked', async () => {
  await render(true);
  await act(async () =>
    document.querySelector<HTMLButtonElement>('[aria-label="Edit release"]')!.click(),
  );
  const field = document.getElementById('release-name');
  assert.ok(field);
  async function refresh(status: number) {
    Object.defineProperty(globalThis, 'fetch', {
      configurable: true,
      value: async () => Response.json({ error: 'Unavailable' }, { status }),
    });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ['releases', 2, 5] });
    });
  }
  await refresh(503);
  await waitFor(() => !!document.body.textContent?.includes(common.loadFailed.title));
  assert.equal(document.getElementById('release-name'), field);
  await refresh(403);
  await waitFor(() => !document.querySelector('article'));
  assert.equal(document.getElementById('release-name'), null);
  assert.ok(!document.body.textContent?.includes('Ship API'));
});

it('asks for issue candidates for the open release', async () => {
  await render(true);
  const add = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === initiatives.issuesEmpty.add,
  );
  await act(async () => add!.click());
  await waitFor(
    () => !!document.querySelector('[role="dialog"]')?.textContent?.includes('Deploy app'),
  );
});
