import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import * as auth from '@/lib/auth-client';
import { SidebarProvider } from '@/components/ui/sidebar';
import * as cloud from '@/cloud';
import nav from '../../../messages/en/nav.json';
import sections from '../../../messages/en/sections.json';
import onboarding from '../../../messages/en/onboarding.json';
import updates from '../../../messages/en/updates.json';
import common from '../../../messages/en/common.json';

// The god mode sidebar lists the sections that are on: none until the build knows which are off,
// then every section but those. Problems carries the number of problems it lists.

type SessionSnapshot = ReturnType<typeof auth.useSession>;
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn(
    target: object,
    method: string,
  ): {
    mockImplementation(implementation: () => unknown): { mockRestore(): void };
  };
};

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'SVGElement',
  'Event',
  'MouseEvent',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'matchMedia',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let sectionsOff: string[] | undefined;
let problems: unknown = null;
let role = 'god';
let asked: string[] = [];
let dom: JSDOM;
let root: Root;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let restoreSpies: () => void;

beforeEach(async () => {
  descriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true });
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
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList;
  Object.defineProperty(dom.window, 'matchMedia', { configurable: true, value: matchMedia });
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
    fetch: {
      configurable: true,
      value: async (input: RequestInfo | URL) => {
        const { pathname } = new URL(String(input));
        asked.push(pathname);
        return Response.json(pathname === '/god/problems' ? problems : null);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  const session = spyOn(auth, 'useSession').mockImplementation(
    () => ({ data: { user: { role } } }) as SessionSnapshot,
  );
  const off = spyOn(cloud, 'useGodSectionsOff').mockImplementation(() => sectionsOff);
  restoreSpies = () => {
    session.mockRestore();
    off.mockRestore();
  };
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  problems = null;
  role = 'god';
  asked = [];
  await act(async () => root.unmount());
  restoreSpies();
  dom.window.close();
  // React work a frame queued before the window closed still reads `window`.
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderSidebar(off: string[] | undefined) {
  sectionsOff = off;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { default: GodSidebar } = await import('./GodSidebar');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={{ nav, sections, onboarding, updates, common }}
          timeZone="UTC"
        >
          <PathnameContext.Provider value="/god/users">
            <SidebarProvider>
              <GodSidebar />
            </SidebarProvider>
          </PathnameContext.Provider>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

function links(): string[] {
  return [...document.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '');
}

it('lists every section while none is off', async () => {
  await renderSidebar([]);

  assert.ok(links().includes('/god/storage'));
  assert.ok(links().includes('/god/jobs'));
});

it('leaves out the sections that are off and a group left with none', async () => {
  await renderSidebar(['storage', 'jobs', 'users', 'teams', 'projects', 'roles']);

  assert.ok(!links().includes('/god/storage'));
  assert.ok(!links().includes('/god/jobs'));
  assert.ok(links().includes('/god/general'));
  assert.ok(!document.body.textContent?.includes(sections.godGroups.management));
});

it('lists no section until the build knows which are off', async () => {
  await renderSidebar(undefined);

  assert.deepEqual(
    links().filter((href) => href.startsWith('/god/')),
    [],
  );
});

it('shows on Problems how many problems it lists', async () => {
  problems = [
    { key: 'exampleAuthSecret', severity: 'critical' },
    { key: 'exampleStorageSecret', severity: 'warning' },
  ];
  await renderSidebar([]);
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  const item = document.querySelector('a[href="/god/problems"]')?.closest('li');
  assert.equal(item?.querySelector('[data-sidebar="menu-badge"]')?.textContent, '2');
});

it('does not ask for the problems for anyone but the instance owner', async () => {
  role = 'user';
  problems = [{ key: 'exampleAuthSecret', severity: 'critical' }];
  await renderSidebar([]);
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  assert.ok(!asked.includes('/god/problems'));
});
