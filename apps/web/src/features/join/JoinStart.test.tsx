import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { SyncProvider } from '@/context/syncContext';
import common from '../../../messages/en/common.json';
import invite from '../../../messages/en/invite.json';
import shell from '../../../messages/en/shell.json';

type SessionSnapshot = ReturnType<(typeof import('@/lib/auth-client'))['useSession']>;
// Loading the test helper without Bun's globals preserves the web app's fetch type.
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    method: string,
  ) => {
    mockImplementation: (implementation: () => SessionSnapshot) => { mockRestore: () => void };
  };
};

const globals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let restoreSession: () => void;
let answer: (path: string) => Response;
let asked: string[];

const user = { id: 'user-1', name: 'Ada', email: 'ada@example.test', emailVerified: false };

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  asked = [];
  user.emailVerified = false;
  answer = (path) => Response.json(path === '/sync/rev' ? { revs: {} } : { items: [], total: 0 });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    Element: { configurable: true, value: dom.window.Element },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        const path = new URL(String(input)).pathname;
        asked.push(path);
        return answer(path);
      },
    },
  });
  const auth = await import('@/lib/auth-client');
  const sessionSpy = spyOn(auth, 'useSession').mockImplementation(
    () => ({ data: { user }, isPending: false, error: null, refetch: async () => {} }) as never,
  );
  restoreSession = () => sessionSpy.mockRestore();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  act(() => root.unmount());
  restoreSession();
  client.clear();
  // useDocumentTitle still answers the change of the title.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderStart() {
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await render();
}

async function render() {
  const { default: JoinStart } = await import('./JoinStart');
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SyncProvider>
          <NextIntlClientProvider locale="en" messages={{ common, invite, shell }} timeZone="UTC">
            <JoinStart />
          </NextIntlClientProvider>
        </SyncProvider>
      </QueryClientProvider>,
    );
  });
  for (let tick = 0; tick < 5; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

const retryButton = () =>
  [...document.querySelectorAll('button')].find((b) => b.textContent === invite.start.retry);

it('shows why the workspaces are refused instead of a retry that fails again', async () => {
  const reason = 'Confirm your email before asking to join a workspace';
  answer = (path) =>
    path === '/join-requests/workspaces'
      ? Response.json({ error: reason }, { status: 403 })
      : Response.json({ revs: {} });

  await renderStart();

  const text = document.body.textContent ?? '';
  assert.ok(asked.includes('/join-requests/workspaces'));
  assert.ok(text.includes(reason));
  assert.ok(!text.includes(invite.start.loadFailed));
  assert.equal(retryButton(), undefined);
});

it('still offers a retry when the workspaces fail to load', async () => {
  answer = (path) =>
    path === '/join-requests/workspaces'
      ? Response.json({ error: 'Unavailable' }, { status: 500 })
      : Response.json({ revs: {} });

  await renderStart();

  assert.ok(document.body.textContent?.includes(invite.start.loadFailed));
  assert.ok(retryButton());
});

it('lists the workspaces once the address is confirmed', async () => {
  const reason = 'Confirm your email before asking to join a workspace';
  answer = (path) =>
    path === '/join-requests/workspaces'
      ? Response.json({ error: reason }, { status: 403 })
      : Response.json({ revs: {} });
  await renderStart();
  assert.ok(document.body.textContent?.includes(reason));

  user.emailVerified = true;
  const workspace = { id: 1, name: 'Acme', color: null, image: null, requested: false };
  answer = (path) =>
    path === '/join-requests/workspaces'
      ? Response.json({ items: [workspace], total: 1 })
      : Response.json(path === '/sync/rev' ? { revs: {} } : { items: [], total: 0 });
  await render();

  const text = document.body.textContent ?? '';
  assert.ok(!text.includes(reason));
  assert.ok(text.includes('Acme'));
});
