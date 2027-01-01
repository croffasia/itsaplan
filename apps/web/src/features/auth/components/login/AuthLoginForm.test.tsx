import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import auth from '../../../../../messages/en/auth.json';
import { qk } from '@/services/queryKeys';
import * as service from '../../services/auth.service';
import AuthLoginForm from './AuthLoginForm';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'SVGElement',
  'Event',
  'MutationObserver',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let restore: (() => void)[];
let pushed: string[];
let providerReturns: unknown[];

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    method: string,
  ) => {
    mockImplementation: (implementation: (...args: unknown[]) => Promise<unknown>) => {
      mockRestore: () => void;
    };
  };
};

const router = {
  push: (path: string) => void pushed.push(path),
  replace() {},
  refresh() {},
  back() {},
  forward() {},
  prefetch() {},
};

async function render(query: string) {
  const passkey = spyOn(service, 'signInWithPasskey').mockImplementation(async () => {});
  const oidc = spyOn(service, 'signInWithOidc').mockImplementation(async (returnTo) => {
    providerReturns.push(returnTo);
  });
  restore = [() => passkey.mockRestore(), () => oidc.mockRestore()];
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <SearchParamsContext.Provider value={new URLSearchParams(query)}>
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" messages={{ auth }} timeZone="UTC">
              <AuthLoginForm />
            </NextIntlClientProvider>
          </QueryClientProvider>
        </SearchParamsContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
}

async function press(label: string) {
  const button = [...document.querySelectorAll('button')].find((one) => one.textContent === label);
  assert.ok(button, label);
  await act(async () => button.click());
}

beforeEach(() => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://web.test/login' });
  for (const name of replacedGlobals) {
    const value = (dom.window as unknown as Record<string, unknown>)[name];
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  pushed = [];
  providerReturns = [];
  restore = [];
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(qk.authConfig, {
    registration: 'open',
    emailPassword: true,
    hasUsers: true,
    google: false,
    oidc: true,
    oidcLabel: 'Company SSO',
  });
  root = createRoot(dom.window.document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  for (const undo of restore) undo();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

describe('AuthLoginForm', () => {
  it('opens the page the reader asked for after a sign-in', async () => {
    await render(`next=${encodeURIComponent('/acme/-/inbox?notification=5')}`);
    await press('Company SSO');
    await press(auth.login.withPasskey);

    assert.deepEqual(providerReturns, ['/acme/-/inbox?notification=5']);
    assert.deepEqual(pushed, ['/acme/-/inbox?notification=5']);
  });

  it('says a magic link that comes back refused has expired or was used', async () => {
    await render('via=magic-link&error=INVALID_TOKEN');

    assert.ok(document.body.textContent?.includes(auth.errors.magicLinkInvalid));
    assert.ok(!document.body.textContent?.includes(auth.errors.invalidToken));
  });

  it('says a refused confirmation link is not valid', async () => {
    await render('verified=1&error=INVALID_TOKEN');

    assert.ok(document.body.textContent?.includes(auth.errors.invalidToken));
  });

  it('opens the start page for an address outside the app', async () => {
    await render(`next=${encodeURIComponent('//evil.test')}`);
    await press('Company SSO');
    await press(auth.login.withPasskey);

    assert.deepEqual(providerReturns, ['/']);
    assert.deepEqual(pushed, ['/']);
  });
});
