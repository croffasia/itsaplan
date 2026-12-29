import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { InstanceProblem } from '@/lib/api/endpoints/god';
import * as auth from '@/lib/auth-client';
import common from '../../../messages/en/common.json';
import nav from '../../../messages/en/nav.json';

// The God mode entry of the rail carries a red mark while god mode lists a critical problem, a
// yellow one while it lists only warnings, and none otherwise. Nobody but the instance owner
// asks for the list. Everyone gets the product documentation in their language.

type SessionSnapshot = ReturnType<typeof auth.useSession>;
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn(
    target: object,
    method: string,
  ): {
    mockImplementation(implementation: () => unknown): { mockRestore(): void };
  };
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let restoreSpies: () => void;
let role: string;
let sectionsOff: string[];
let problems: InstanceProblem[];
let asked: string[];

const settle = async () => {
  for (let i = 0; i < 10; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
};

async function render(locale = 'en') {
  const { default: SidebarRailTools } = await import('./SidebarRailTools');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale={locale} messages={{ common, nav }} timeZone="UTC">
          <SidebarRailTools />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

const godLink = () => document.querySelector<HTMLAnchorElement>('a[href="/god"]');
const mark = () => {
  if (godLink()?.querySelector('.bg-destructive')) return 'critical';
  if (godLink()?.querySelector('.bg-warning')) return 'warning';
  return null;
};

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    SVGElement: dom.window.SVGElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  role = 'god';
  sectionsOff = [];
  problems = [];
  asked = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const { pathname } = new URL(String(input));
    asked.push(pathname);
    if (pathname === '/god/problems') return Response.json(problems);
    if (pathname === '/workspaces') return Response.json([]);
    return Response.json(null);
  }) as typeof fetch;
  // Imported once the window exists: Radix, which `@/cloud` loads, decides on import whether there
  // is a document, and a later test file in the same process would keep that choice.
  const cloud = await import('@/cloud');
  const session = spyOn(auth, 'useSession').mockImplementation(
    () => ({ data: { user: { role } }, isPending: false }) as SessionSnapshot,
  );
  const off = spyOn(cloud, 'useGodSectionsOff').mockImplementation(() => sectionsOff);
  restoreSpies = () => {
    session.mockRestore();
    off.mockRestore();
  };
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  restoreSpies();
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

it('marks God mode red while a problem is critical', async () => {
  problems = [
    { key: 'exampleDatabasePassword', severity: 'warning' },
    { key: 'exampleAuthSecret', severity: 'critical' },
  ];

  await render();

  assert.equal(mark(), 'critical');
  assert.equal(godLink()?.getAttribute('aria-label'), nav.godModeProblems);
});

it('marks God mode yellow while every problem is a warning', async () => {
  problems = [{ key: 'exampleStorageSecret', severity: 'warning' }];

  await render();

  assert.equal(mark(), 'warning');
});

it('leaves God mode unmarked while there is no problem', async () => {
  await render();

  assert.ok(godLink());
  assert.equal(mark(), null);
  assert.equal(godLink()?.getAttribute('aria-label'), nav.godMode);
});

it('does not ask for the problems for anyone but the instance owner', async () => {
  role = 'user';
  problems = [{ key: 'exampleAuthSecret', severity: 'critical' }];

  await render();

  assert.equal(godLink(), null);
  assert.ok(!asked.includes('/god/problems'));
});

it('does not ask for the problems while their section is off', async () => {
  sectionsOff = ['problems'];
  problems = [{ key: 'exampleAuthSecret', severity: 'critical' }];

  await render();

  assert.ok(godLink());
  assert.equal(mark(), null);
  assert.ok(!asked.includes('/god/problems'));
});

for (const [locale, href] of [
  ['en', 'https://itsaplan.dev/docs'],
  ['pt-BR', 'https://itsaplan.dev/pt-BR/docs'],
]) {
  it(`opens the documentation in a new tab, in ${locale}`, async () => {
    role = 'user';

    await render(locale);

    const link = document.querySelector<HTMLAnchorElement>(
      `a[aria-label="${common.documentation}"]`,
    );
    assert.equal(link?.getAttribute('href'), href);
    assert.equal(link?.target, '_blank');
  });
}
