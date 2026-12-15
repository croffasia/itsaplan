import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import {
  PathnameContext,
  PathParamsContext,
} from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import type { StateType } from '@/lib/api/endpoints/columns';
import type { FavoriteIssue } from '@/lib/api/endpoints/issues';
import type { Project } from '@/lib/api/endpoints/projects';
import { qk } from '@/services/queryKeys';
import nav from '../../../messages/en/nav.json';
import common from '../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLButtonElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MouseEvent',
  'KeyboardEvent',
  'DOMRect',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IntersectionObserver',
  'matchMedia',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let requests: { url: string; method: string; body: unknown }[];
let client: QueryClient;

function favorite(
  id: number,
  projectRef: string,
  sequenceNumber: number,
  title: string,
  stateType: StateType = 'unstarted',
): FavoriteIssue {
  return {
    id,
    sequenceNumber,
    identifier: `${projectRef.split('.')[1]}-${sequenceNumber}`,
    title,
    archived: false,
    column: { stateType, color: '#999999' },
    projectId: projectRef === 'eng.P01' ? 1 : projectRef === 'ops.OPS' ? 2 : 3,
    projectRef,
  };
}

const release = favorite(10, 'eng.P01', 12, 'Release 2.4 regression');
const keys = favorite(20, 'ops.OPS', 3, 'Rotate keys', 'started');
const launch = favorite(30, 'lab.LAB', 5, 'Beta launch');

// The page is in the acme workspace; the lab project is in another one.
const projects = [
  { id: 1, ref: 'eng.P01', workspaceSlug: 'acme' },
  { id: 2, ref: 'ops.OPS', workspaceSlug: 'acme' },
  { id: 3, ref: 'lab.LAB', workspaceSlug: 'beta' },
] as Project[];

async function renderFavorites(
  issues: FavoriteIssue[],
  { pathname = '/home', prepare }: { pathname?: string; prepare?: (qc: QueryClient) => void } = {},
) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  client.setQueryData(qk.favoriteIssues, issues);
  client.setQueryData(qk.projects, projects);
  prepare?.(client);
  // Imported once the DOM is in place: Radix picks its layout effect when first loaded.
  const { default: SidebarFavoritesNav } = await import('./SidebarFavoritesNav');
  const { SidebarProvider } = await import('@/components/ui/sidebar');
  const { SyncProvider } = await import('@/context/syncContext');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ nav, common }} timeZone="UTC">
          <PathParamsContext.Provider value={{ workspaceSlug: 'acme' }}>
            <PathnameContext.Provider value={pathname}>
              <SyncProvider>
                <SidebarProvider>
                  <SidebarFavoritesNav />
                </SidebarProvider>
              </SyncProvider>
            </PathnameContext.Provider>
          </PathParamsContext.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

function links() {
  return [...document.querySelectorAll<HTMLAnchorElement>('a')].map((a) => ({
    href: a.getAttribute('href'),
    text: a.textContent,
    active: a.getAttribute('data-active') === 'true',
  }));
}

// The menu items open now, by label, with whether each is disabled.
function menuItems(): Map<string, HTMLElement> {
  return new Map(
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].map((item) => [
      item.textContent ?? '',
      item,
    ]),
  );
}

async function openRowMenu(title: string) {
  const trigger = document.querySelector<HTMLButtonElement>(
    `button[aria-label="${nav.favorites.moreActions.replace('{name}', title)}"]`,
  )!;
  await act(async () => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  return menuItems();
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    pretendToBeVisual: true,
    url: 'https://app.test/home',
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  const matchMedia = () =>
    ({
      matches: false,
      media: '',
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
  Object.defineProperty(dom.window, 'matchMedia', { configurable: true, value: matchMedia });
  requests = [];
  Object.defineProperties(globalThis, {
    matchMedia: { configurable: true, value: matchMedia },
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: dom.window.requestAnimationFrame.bind(dom.window),
    },
    cancelAnimationFrame: {
      configurable: true,
      value: dom.window.cancelAnimationFrame.bind(dom.window),
    },
    ResizeObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    // A link prefetches once it is in view; here it never comes into view.
    IntersectionObserver: {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    },
    // A write is answered at once; a read (the sync poll, the list read again after a write)
    // never is, so the list stays what the test put in the cache.
    fetch: {
      configurable: true,
      value: (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        requests.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
        if (method === 'GET') return new Promise<Response>(() => {});
        return Promise.resolve(
          method === 'PUT' ? Response.json([]) : new Response(null, { status: 204 }),
        );
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('SidebarFavoritesNav', () => {
  it('renders nothing without favorites', async () => {
    await renderFavorites([]);
    assert.equal(document.querySelector('#root')!.textContent, '');
  });

  it('lists the favorites in their order, linked to each issue page in the workspace', async () => {
    await renderFavorites([keys, release]);
    assert.ok(document.body.textContent?.includes(nav.favorites.title));
    assert.deepEqual(links(), [
      { href: '/acme/ops/issue/OPS-3', text: 'Rotate keys', active: false },
      { href: '/acme/eng/issue/P01-12', text: 'Release 2.4 regression', active: false },
    ]);
  });

  it('leaves out the favorites of another workspace and orders the rest among themselves', async () => {
    await renderFavorites([keys, launch, release]);
    assert.deepEqual(
      links().map((link) => link.text),
      ['Rotate keys', 'Release 2.4 regression'],
    );

    const items = await openRowMenu(keys.title);
    await act(async () => items.get(nav.favorites.moveDown)!.click());
    const write = requests.find((request) => request.method === 'PUT')!;
    assert.deepEqual(write.body, { orderedIds: [release.id, keys.id] });
  });

  it('renders nothing when all favorites are in another workspace', async () => {
    await renderFavorites([launch]);
    assert.equal(document.querySelector('#root')!.textContent, '');
  });

  it('marks the open issue active', async () => {
    await renderFavorites([release, keys], { pathname: '/acme/ops/issue/OPS-3' });
    assert.deepEqual(
      links().map((link) => link.active),
      [false, true],
    );
  });

  it('folds under its heading and remembers it', async () => {
    await renderFavorites([release, keys]);
    const heading = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === nav.favorites.title,
    )!;
    await act(async () => heading.click());
    assert.deepEqual(links(), []);
    assert.equal(localStorage.getItem('sidebar-favorites-open'), 'closed');
  });

  it('moves a favorite from its menu and saves the new order', async () => {
    await renderFavorites([release, keys]);
    const items = await openRowMenu(release.title);
    assert.equal(items.get(nav.favorites.moveUp)!.getAttribute('aria-disabled'), 'true');

    await act(async () => items.get(nav.favorites.moveDown)!.click());
    // The query cache notifies its observers on a timer, after the click's own work.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
    assert.deepEqual(
      links().map((link) => link.text),
      ['Rotate keys', 'Release 2.4 regression'],
    );
    const write = requests.find((request) => request.method === 'PUT')!;
    assert.ok(write.url.endsWith('/issues/favorites/reorder'));
    assert.deepEqual(write.body, { orderedIds: [keys.id, release.id] });
  });

  it('removes a favorite from its right-click menu', async () => {
    await renderFavorites([release, keys]);
    const link = document.querySelector<HTMLAnchorElement>('a[href="/acme/ops/issue/OPS-3"]')!;
    await act(async () => {
      link.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 8, clientY: 8 }),
      );
    });

    await act(async () => menuItems().get(nav.favorites.remove)!.click());
    const write = requests.find((request) => request.method === 'DELETE')!;
    assert.ok(write.url.endsWith(`/issues/${keys.id}/favorite`));
  });

  it('lists the pinned boards and favorite initiatives of the workspace before the issues', async () => {
    await renderFavorites([keys], {
      prepare: (qc) => {
        qc.setQueryData(qk.workspaces, [{ id: 7, slug: 'acme', name: 'Acme' }]);
        qc.setQueryData(qk.boards, [
          { id: 4, workspaceId: 7, name: 'Roadmap', icon: null, favorite: true, display: {} },
          { id: 5, workspaceId: 7, name: 'Plain', icon: null, favorite: false, display: {} },
          { id: 6, workspaceId: 8, name: 'Elsewhere', icon: null, favorite: true, display: {} },
        ]);
        qc.setQueryData(qk.workspaceFavoriteInitiatives(7), [
          { id: 9, teamId: 1, title: 'Q3 Launch', status: 'active' },
        ]);
      },
    });
    assert.deepEqual(
      links().map((link) => [link.href, link.text]),
      [
        ['/acme/-/boards/4', 'Roadmap'],
        ['/acme/-/initiatives/9', 'Q3 Launch'],
        ['/acme/ops/issue/OPS-3', 'Rotate keys'],
      ],
    );
  });
});
