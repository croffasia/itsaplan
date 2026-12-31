import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { InstanceAuthSettings, InstanceAuthSettingsPatch } from '@/lib/api/endpoints/god';
import god from '../../../../../messages/en/god.json';
import sections from '../../../../../messages/en/sections.json';
import common from '../../../../../messages/en/common.json';

// Trusting provider addresses stays stored when the providers go away, and applies to the
// next provider set up. It needs a provider to be turned on, never to be turned off.

let dom: JSDOM;
let root: Root;
let queryClient: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let saved: InstanceAuthSettingsPatch[];

const settings = {
  registration: 'invite',
  autoJoin: null,
  requireEmailVerification: false,
  magicLink: false,
  emailPassword: true,
  trustProviderEmails: true,
  personalWorkspaces: true,
  personalWorkspacesAvailable: true,
  inviteTtlDays: 7,
  inviteSearch: false,
  allowedEmailDomains: [],
  signInRateLimit: 3,
  emailRateLimit: 3,
  magicLinkRateLimit: 5,
  hasEmailProvider: false,
  hasSsoProvider: false,
} satisfies InstanceAuthSettings;

const wait = (ms = 20) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

async function render(authSettings: InstanceAuthSettings) {
  const { default: GodAuthenticationForm } = await import('./GodAuthenticationForm');
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ god, sections, common }} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          <GodAuthenticationForm authSettings={authSettings} />
        </QueryClientProvider>
      </NextIntlClientProvider>,
    ),
  );
  await wait();
}

function trustSwitch() {
  const title = [...document.querySelectorAll('div')].find(
    (element) => element.textContent === god.authentication.trustProviderEmails,
  );
  const row = title?.parentElement?.parentElement;
  const result = row?.querySelector<HTMLButtonElement>('button[role="switch"]');
  assert.ok(result, 'Missing the trust switch');
  return result;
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
    url: 'https://planner.test/god/authentication',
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
  saved = [];
  globalThis.fetch = (async (input, init) => {
    const { pathname } = new URL(String(input));
    if (pathname === '/god/auth-settings' && init?.method === 'PUT') {
      const patch = JSON.parse(String(init.body)) as InstanceAuthSettingsPatch;
      saved.push(patch);
      return Response.json({ ...settings, ...patch });
    }
    return Response.json(settings);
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

describe('GodAuthenticationForm trust switch', () => {
  it('turns trust off while no sign-in provider is set up', async () => {
    await render(settings);

    assert.equal(trustSwitch().disabled, false);
    await click(trustSwitch());
    await click(button(common.save));

    assert.equal(saved.length, 1);
    assert.equal(saved[0].trustProviderEmails, false);
  });

  it('does not turn trust on while no sign-in provider is set up', async () => {
    await render({ ...settings, trustProviderEmails: false });

    assert.equal(trustSwitch().disabled, true);
  });
});
