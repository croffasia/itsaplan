import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { PREFERENCE_DEFAULTS, useUpdateAccountPreferences } from '@/services/preferences.service';
import { qk } from '@/services/queryKeys';

type SessionSnapshot = ReturnType<(typeof import('@/lib/auth-client'))['useSession']>;
// The auth client binds fetch when it loads, so the session is stubbed with spyOn.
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
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
const BROWSER_ZONE = 'Pacific/Auckland';
const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };

let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let restoreSession: () => void;
let restoreZone: () => void;
let patches: Record<string, unknown>[];
let stored: typeof PREFERENCE_DEFAULTS;
let pickTimezone: (zone: string) => void = () => {};

// The timezone picker's save.
function Picker() {
  const update = useUpdateAccountPreferences();
  pickTimezone = (timezone) => update.mutate({ timezone });
  return null;
}

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  patches = [];
  stored = { ...PREFERENCE_DEFAULTS, timezone: 'Europe/Madrid' };
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request, init?: RequestInit) => {
        const path = new URL(String(input)).pathname;
        if (path === '/account/preferences' && init?.method === 'PATCH') {
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          patches.push(body);
          stored = { ...stored, ...body };
          return Response.json(stored);
        }
        if (path === '/account/preferences') return Response.json(stored);
        return Response.json(null);
      },
    },
  });
  const proto = Intl.DateTimeFormat.prototype;
  const original = proto.resolvedOptions;
  proto.resolvedOptions = function (this: Intl.DateTimeFormat) {
    return { ...original.call(this), timeZone: BROWSER_ZONE };
  };
  restoreZone = () => {
    proto.resolvedOptions = original;
  };
  const auth = await import('@/lib/auth-client');
  const sessionSpy = spyOn(auth, 'useSession').mockImplementation(
    () =>
      ({
        data: { user: { id: 'u1' } },
        isPending: false,
        error: null,
        refetch: async () => {},
      }) as never,
  );
  restoreSession = () => sessionSpy.mockRestore();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.accountPreferences, stored);
});

afterEach(() => {
  act(() => root.unmount());
  restoreSession();
  restoreZone();
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

async function mount() {
  const { default: PreferencesSync } = await import('./preferences-sync');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{}} timeZone="UTC">
            <PreferencesSync />
            <Picker />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    );
  });
}

it('keeps a UTC the person picks instead of saving the browser zone over it', async () => {
  await mount();
  await settle();

  await act(async () => pickTimezone('UTC'));
  await settle();

  assert.deepEqual(patches, [{ timezone: 'UTC' }]);
  assert.equal(stored.timezone, 'UTC');
});

it('saves the browser zone over an untouched UTC once per load', async () => {
  stored = { ...stored, timezone: 'UTC' };
  client.setQueryData(qk.accountPreferences, stored);
  await mount();
  await settle();
  assert.deepEqual(patches, [{ timezone: BROWSER_ZONE }]);

  await act(async () => pickTimezone('UTC'));
  await settle();
  assert.deepEqual(patches, [{ timezone: BROWSER_ZONE }, { timezone: 'UTC' }]);
});
