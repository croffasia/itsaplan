import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import type { InstanceOidcSettings } from '@/lib/api/endpoints/god';
import type { GodOidcForm } from './useGodOidcForm';

// The Enabled switch shows what a save sends: a save without the discovery URL or the client
// ID turns the provider off, so the switch reads off as soon as either is cleared.
let saved: { enabled?: boolean }[] = [];

const settings: InstanceOidcSettings = {
  enabled: true,
  label: '',
  discoveryUrl: 'https://idp.test/.well-known/openid-configuration',
  clientId: 'planner',
  hasClientSecret: true,
  scopes: ['openid', 'profile', 'email'],
  pkce: true,
  redirectUri: 'https://api.test/api/auth/oauth2/callback/oidc',
};

let dom: JSDOM;
let root: Root;
let form: GodOidcForm;
let client: QueryClient;
const replaced = ['window', 'document', 'fetch', 'IS_REACT_ACT_ENVIRONMENT'] as const;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  originals = new Map(replaced.map((n) => [n, Object.getOwnPropertyDescriptor(globalThis, n)]));
  dom = new JSDOM('<!doctype html><div id="root"></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    fetch: {
      configurable: true,
      value: async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PUT') saved.push(JSON.parse(String(init.body)));
        return Response.json(settings);
      },
    },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://api.test', privacyUrl: '', termsUrl: '' },
  });
  saved = [];
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(dom.window.document.querySelector('#root')!);
  const { useGodOidcForm } = await import('./useGodOidcForm');
  function Probe() {
    form = useGodOidcForm(settings);
    return null;
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  // React Query notifies on a timer; let it run while this window still exists.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

const step = (fn: () => void) => act(async () => fn());

describe('useGodOidcForm Enabled switch', () => {
  it('reads off once the discovery URL is cleared, as the save sends it', async () => {
    assert.equal(form.enabled, true);

    await step(() => form.setDiscoveryUrl(''));
    assert.equal(form.enabled, false);

    await act(async () => form.save());
    assert.equal(saved[0].enabled, false);
  });

  it('reads off once the client ID is cleared', async () => {
    await step(() => form.setClientId('  '));

    assert.equal(form.enabled, false);
  });

  it('stays on without only the secret, which the API refuses instead', async () => {
    await step(() => form.setDiscoveryUrl('https://other.test/.well-known/openid-configuration'));

    assert.equal(form.hasCredentials, false);
    assert.equal(form.enabled, true);
  });
});
