import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { InstanceGoogleSettings, InstanceOidcSettings } from '@/lib/api/endpoints/god';
import god from '../../../../../messages/en/god.json';
import sections from '../../../../../messages/en/sections.json';
import common from '../../../../../messages/en/common.json';

// While password sign-in is off, the API refuses a provider write that leaves neither
// provider usable, judged against what is stored for the other one. One Save that turns
// one provider off and the other on has to store the one turned on first.

let dom: JSDOM;
let root: Root;
let queryClient: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let writes: string[];

const google: InstanceGoogleSettings = {
  enabled: true,
  clientId: 'client.apps.googleusercontent.com',
  hasClientSecret: true,
  redirectUri: 'http://api.test/api/auth/callback/google',
};

const oidc: InstanceOidcSettings = {
  enabled: false,
  label: '',
  discoveryUrl: 'https://idp.test/.well-known/openid-configuration',
  clientId: 'planner',
  hasClientSecret: true,
  scopes: ['openid', 'profile', 'email'],
  pkce: true,
  redirectUri: 'http://api.test/api/auth/oauth2/callback/oidc',
};

const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function render(googleSettings: InstanceGoogleSettings, oidcSettings: InstanceOidcSettings) {
  const { default: GodAuthProviderForm } = await import('./GodAuthProviderForm');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ god, sections, common }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <GodAuthProviderForm googleSettings={googleSettings} oidcSettings={oidcSettings} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await wait();
}

// The page renders the OIDC section above the Google one.
function switches() {
  const [oidcSwitch, googleSwitch] =
    document.querySelectorAll<HTMLButtonElement>('button[role="switch"]');
  assert.ok(oidcSwitch && googleSwitch, 'Missing a provider switch');
  return { oidcSwitch, googleSwitch };
}

function button(label: string) {
  const result = [...document.querySelectorAll('button')].find(
    (element) => element.textContent?.trim() === label,
  );
  assert.ok(result, `Missing button: ${label}`);
  return result;
}

async function click(element: HTMLElement) {
  await act(async () => {
    element.click();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/god/auth-provider',
    pretendToBeVisual: true,
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    HTMLFormElement: dom.window.HTMLFormElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    CustomEvent: dom.window.CustomEvent,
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
  originalFetch = globalThis.fetch;
  writes = [];
  globalThis.fetch = (async (input, init) => {
    const { pathname } = new URL(String(input));
    if (init?.method === 'PUT') writes.push(pathname);
    const stored = pathname === '/god/google-settings' ? google : oidc;
    return Response.json({ ...stored, ...JSON.parse(String(init?.body ?? '{}')) });
  }) as typeof fetch;
  queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  await wait(5);
  queryClient.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('GodAuthProviderForm save order', () => {
  it('stores OIDC first when one Save turns OIDC on and Google off', async () => {
    await render(google, oidc);

    await click(switches().oidcSwitch);
    await click(switches().googleSwitch);
    await click(button(common.save));

    assert.deepEqual(writes, ['/god/oidc-settings', '/god/google-settings']);
  });

  it('stores Google first when one Save turns Google on and OIDC off', async () => {
    await render({ ...google, enabled: false }, { ...oidc, enabled: true });

    await click(switches().oidcSwitch);
    await click(switches().googleSwitch);
    await click(button(common.save));

    assert.deepEqual(writes, ['/god/google-settings', '/god/oidc-settings']);
  });
});
