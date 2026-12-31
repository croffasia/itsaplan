import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import * as auth from '@/lib/auth-client';
import * as sync from '@/context/syncContext';
import type { ScopeWatcher } from '@/context/syncContext';
import { qk } from '@/services/queryKeys';
import { revScope } from '@/utils/revScopes';
import nav from '../../messages/en/nav.json';
import sections from '../../messages/en/sections.json';

// The rail's AI Team mark shows while an agent works, on a project's pages too, where no other
// reader of the same count keeps it live.

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let watchers: ScopeWatcher[];
let restore: (() => void)[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: async () => Response.json([]) },
  });
  watchers = [];
  const subscribe = spyOn(sync, 'useSyncSubscribe').mockReturnValue((watcher: ScopeWatcher) => {
    watchers.push(watcher);
    return () => {};
  });
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: { user: { id: 'viewer' } },
    isPending: false,
    error: null,
  });
  restore = [() => subscribe.mockRestore(), () => session.mockRestore()];
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  for (const undo of restore) undo();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it("keeps the rail's count of working runs live", async () => {
  const { useHomeNavSections } = await import('./useHomeNavSections');
  function Probe() {
    useHomeNavSections();
    return null;
  }
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ nav, sections }} timeZone="UTC">
          <Probe />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });

  const running = JSON.stringify(qk.runningRuns(null));
  const live = watchers.find(
    (watcher) =>
      watcher.scope === revScope.runnerQueue &&
      watcher.targets.some((target) => JSON.stringify(target) === running),
  );
  assert.ok(live, JSON.stringify(watchers.map((watcher) => watcher.scope)));
});
