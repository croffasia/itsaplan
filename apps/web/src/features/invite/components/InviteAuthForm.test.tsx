import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { qk } from '@/services/queryKeys';
import auth from '../../../../messages/en/auth.json';
import invite from '../../../../messages/en/invite.json';
import common from '../../../../messages/en/common.json';
import InviteStep from './InviteStep';

type Spy = {
  mockImplementation: (implementation: (input: unknown) => unknown) => Spy;
  mockRestore: () => void;
};
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => Spy;
};
const token = '00000000-0000-4000-8000-000000000001';
const email = 'invited@example.test';
const callbackURL = `https://web.test/invite/${token}`;
const confirmation = auth.register.confirmDescription.replace('{email}', email);
const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'HTMLInputElement',
  'Event',
  'IS_REACT_ACT_ENVIRONMENT',
  'fetch',
] as const;
let dom: JSDOM;
let originals: Map<string, PropertyDescriptor | undefined>;
let client: QueryClient;
let root: Root;
let spies: Spy[];
let session: 'loading' | 'signedOut' | 'confirmed';
let projectKey: string | null;
let requests: string[];
let navigations: string[];

beforeEach(async () => {
  originals = new Map(
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: callbackURL });
  for (const key of globals) {
    if (key in dom.window)
      Object.defineProperty(globalThis, key, {
        configurable: true,
        value: dom.window[key as keyof typeof dom.window],
      });
  }
  const sdk = await import('@/lib/auth-client');
  spies = [
    spyOn(sdk, 'useSession').mockImplementation(() => ({
      isPending: session === 'loading',
      data: session === 'confirmed' ? { user: { email } } : null,
    })),
  ];
  projectKey = null;
  requests = [];
  navigations = [];
  Object.defineProperties(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        requests.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
        return Response.json({ workspaceSlug: 'acme', teamRef: 'design', projectKey });
      },
    },
  });
  client = new QueryClient();
  client.setQueryData(qk.authConfig, { emailPassword: true });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  for (const spy of spies) spy.mockRestore();
  client.clear();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

async function renderStep(hasAccount: boolean, state: typeof session = 'signedOut') {
  session = state;
  const router = {
    push: (path: string) => navigations.push(path),
    refresh: () => navigations.push('refresh'),
  };
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <SearchParamsContext.Provider value={new URLSearchParams()}>
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" messages={{ invite, auth, common }} timeZone="UTC">
              <InviteStep
                token={token}
                invite={{
                  token,
                  email,
                  hasAccount,
                  teamName: 'Design',
                  teamImage: null,
                  teamRef: 'design',
                  workspaceSlug: 'acme',
                  projectKey,
                  projectName: null,
                  teamRole: 'member',
                  role: null,
                  roleId: null,
                  roleName: null,
                  status: 'pending',
                  createdAt: '2026-01-01T00:00:00Z',
                  expired: false,
                  locked: false,
                }}
              />
            </NextIntlClientProvider>
          </QueryClientProvider>
        </SearchParamsContext.Provider>
      </AppRouterContext.Provider>,
    ),
  );
}

async function submit(hasAccount: boolean, response: object) {
  // Better Auth captures fetch at import, so replace its method group for this request.
  const sdk = await import('@/lib/auth-client');
  const method = spyOn(sdk, hasAccount ? 'signIn' : 'signUp');
  spies.push(method);
  let sent: { email: string; callbackURL?: string } | undefined;
  Object.assign(method, {
    email: async (input: typeof sent) => {
      sent = input;
      return response;
    },
  });
  await renderStep(hasAccount);
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (const field of document.querySelectorAll('input[type="password"]')) {
      set.call(field, 'test-password');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await act(async () => document.querySelector('form')!.requestSubmit());
  assert.equal(sent?.email, email);
  return sent;
}

async function mockResends(failFirst = false) {
  const sdk = await import('@/lib/auth-client');
  const sent: unknown[] = [];
  spies.push(
    spyOn(sdk, 'sendVerificationEmail').mockImplementation(async (input) => {
      sent.push(input);
      if (failFirst && sent.length === 1) return { data: null, error: { status: 429 } };
      return { data: { status: true }, error: null };
    }),
  );
  return sent;
}

function resendButton() {
  return [...document.querySelectorAll('button')].find(
    (b) => b.textContent === 'send a new confirmation email',
  );
}

async function resend() {
  const button = resendButton();
  assert.ok(button);
  await act(async () => button.click());
}

it('keeps the invite pending until the address is confirmed and offers sign-in', async () => {
  const signup = await submit(false, { data: { token: null }, error: null });
  assert.deepEqual(requests, []);
  assert.deepEqual(navigations, []);
  assert.equal(signup.callbackURL, callbackURL);
  assert.ok(document.body.textContent?.includes(confirmation));
  assert.equal(document.querySelector<HTMLInputElement>('#invite-password')!.value, '');
  const button = document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  assert.equal(button.textContent, invite.signIn);
  assert.equal(button.disabled, false);
});

it('keeps the confirmation notice through a signed-out session refresh', async () => {
  await renderStep(false, 'loading');
  assert.equal(document.body.textContent, common.loading);
  await submit(false, { data: { token: null }, error: null });
  await renderStep(false, 'loading');
  await renderStep(false, 'signedOut');
  assert.ok(document.body.textContent?.includes(confirmation));
  assert.ok(resendButton());
  assert.deepEqual(requests, []);
});

it('waits for the confirmed invitee to choose whether to join', async () => {
  await renderStep(true, 'loading');
  await renderStep(true, 'confirmed');
  const buttons = [...document.querySelectorAll('button')];
  assert.deepEqual(
    buttons.map((button) => button.textContent),
    [invite.accept, invite.decline],
  );
  assert.deepEqual(requests, []);
  await act(async () => buttons[0]!.click());
  assert.deepEqual(requests, [`/invites/${token}/accept`]);
});

it('lets a new invitee retry a refused resend before signing in', async () => {
  const resends = await mockResends(true);
  await submit(false, { data: { token: null }, error: null });
  await resend();
  assert.ok(document.body.textContent?.includes(auth.errors.tooManyRequests));
  assert.equal(document.body.textContent?.includes(confirmation), false);
  assert.equal(document.body.textContent?.includes(auth.login.unconfirmedResent), false);
  await resend();
  assert.deepEqual(resends, [
    { email, callbackURL },
    { email, callbackURL },
  ]);
  assert.ok(document.body.textContent?.includes(auth.login.unconfirmedResent));
  assert.equal(document.body.textContent?.includes(auth.errors.tooManyRequests), false);
  assert.deepEqual(requests, []);
  assert.deepEqual(navigations, []);
});

for (const key of [null, 'WEB']) {
  it(`accepts a ${key ? 'project' : 'team'} invite when registration opens a session`, async () => {
    projectKey = key;
    await submit(false, { data: { token: 'session' }, error: null });
    assert.deepEqual(requests, [`/invites/${token}/accept`]);
    assert.deepEqual(navigations, [key ? '/acme/design/WEB' : '/', 'refresh']);
  });
}

it('resends the confirmation link back to this invite after an unverified sign-in', async () => {
  const resends = await mockResends();
  await submit(true, { data: null, error: { code: 'EMAIL_NOT_VERIFIED', status: 403 } });
  assert.ok(document.body.textContent?.includes(auth.errors.emailNotVerified));
  await resend();
  assert.deepEqual(resends, [{ email, callbackURL }]);
  assert.ok(document.body.textContent?.includes(auth.login.unconfirmedResent));
  assert.deepEqual(requests, []);
  assert.deepEqual(navigations, []);
});

it('does not offer a confirmation link for another sign-in refusal', async () => {
  await submit(true, { data: null, error: { code: 'ACCOUNT_DEACTIVATED', status: 403 } });
  assert.ok(document.body.textContent?.includes(auth.errors.accountDeactivated));
  assert.equal(resendButton(), undefined);
});
