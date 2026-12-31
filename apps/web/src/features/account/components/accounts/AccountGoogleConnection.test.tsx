import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { qk } from '@/services/queryKeys';
import account from '../../../../../messages/en/account.json';
import common from '../../../../../messages/en/common.json';

// Disconnecting Google is held back while it is the only way in. A password counts only while
// the instance accepts password sign-in, and an account without one is offered a link to set
// it when the instance can mail it.

type Spy = {
  mockImplementation: (implementation: (...args: never[]) => unknown) => Spy;
  mockRestore: () => void;
};
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => Spy;
};

const labels = account.accounts;
const email = 'ada@example.test';

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let spies: Spy[];
let resetRequests: unknown[];

function setUp(config: { emailPassword: boolean; emailEnabled: boolean }, providers: string[]) {
  client.setQueryData(qk.authConfig, { google: true, magicLink: false, ...config });
  client.setQueryData(
    qk.linkedAccounts,
    providers.map((providerId) => ({ id: providerId, providerId, accountId: providerId })),
  );
  client.setQueryData(qk.linkedAccountInfo('google'), email);
}

async function render() {
  const { default: AccountGoogleConnection } = await import('./AccountGoogleConnection');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ account, common }} timeZone="UTC">
          <AccountGoogleConnection />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

const text = () => document.body.textContent ?? '';
const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (el) => el.textContent?.trim() === name,
  ) ?? null;

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/account/accounts',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    CustomEvent: dom.window.CustomEvent,
    Event: dom.window.Event,
    MutationObserver: dom.window.MutationObserver,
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
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  resetRequests = [];
  const sdk = await import('@/lib/auth-client');
  spies = [
    spyOn(sdk, 'useSession').mockImplementation(() => ({
      data: { user: { id: 'user-1', email } },
      isPending: false,
      error: null,
    })),
    spyOn(sdk, 'requestPasswordReset').mockImplementation(async (input: unknown) => {
      resetRequests.push(input);
      return { data: { status: true }, error: null };
    }),
  ];
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  for (const spy of spies.reverse()) spy.mockRestore();
  client.clear();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('AccountGoogleConnection', () => {
  it('offers to disconnect Google from an account that also signs in with a password', async () => {
    setUp({ emailPassword: true, emailEnabled: true }, ['credential', 'google']);
    await render();

    assert.ok(button(labels.disconnect));
  });

  it('keeps Google while the instance refuses password sign-in, password or not', async () => {
    setUp({ emailPassword: false, emailEnabled: true }, ['credential', 'google']);
    await render();

    assert.equal(button(labels.disconnect), null);
    assert.equal(button(labels.setPasswordFirst), null);
    assert.ok(text().includes(labels.onlyWayIn));

    setUp({ emailPassword: false, emailEnabled: true }, ['google']);
    await render();

    assert.equal(button(labels.disconnect), null);
    assert.equal(button(labels.setPasswordFirst), null);
    assert.ok(text().includes(labels.onlyWayIn));
  });

  it('mails an account without a password a link to set one', async () => {
    setUp({ emailPassword: true, emailEnabled: true }, ['google']);
    await render();

    assert.equal(button(labels.disconnect), null);
    const setPassword = button(labels.setPasswordFirst);
    assert.ok(setPassword);
    await act(async () => {
      setPassword.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    assert.deepEqual(resetRequests, [
      {
        email,
        redirectTo: `https://planner.test/reset-password?email=${encodeURIComponent(email)}`,
      },
    ]);
  });

  it('offers no password link when the instance cannot send mail', async () => {
    setUp({ emailPassword: true, emailEnabled: false }, ['google']);
    await render();

    assert.equal(button(labels.setPasswordFirst), null);
    assert.equal(button(labels.disconnect), null);
    assert.ok(text().includes(labels.onlyWayIn));
  });
});
