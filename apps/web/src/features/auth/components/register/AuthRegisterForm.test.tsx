import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import { qk } from '@/services/queryKeys';
import auth from '../../../../../messages/en/auth.json';
import common from '../../../../../messages/en/common.json';

const replacedGlobals = [
  'window',
  'document',
  'DocumentFragment',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLInputElement',
  'HTMLFormElement',
  'SVGElement',
  'Event',
  'MutationObserver',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let restore: (() => void) | undefined;

const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (
    target: object,
    method: string,
  ) => {
    mockImplementation: (implementation: (...args: never[]) => Promise<unknown>) => {
      mockRestore: () => void;
    };
  };
};

const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };

async function render(passwordEnabled: boolean, hasUsers = true) {
  client.setQueryData(qk.authConfig, {
    registration: 'open',
    emailPassword: passwordEnabled,
    hasUsers,
    google: false,
    oidc: true,
    oidcLabel: 'Company SSO',
  });
  const service = await import('../../services/auth.service');
  const spy = spyOn(service, 'signInWithOidc').mockImplementation(async () => {
    throw new service.AuthError('Too many requests', undefined, 429);
  });
  restore = () => spy.mockRestore();
  const { default: AuthRegisterForm } = await import('./AuthRegisterForm');
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ auth, common }} timeZone="UTC">
            <AuthRegisterForm />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
}

async function signInWithProvider() {
  const button = [...document.querySelectorAll('button')].find(
    (one) => one.textContent === 'Company SSO',
  );
  assert.ok(button);
  await act(async () => button.click());
  assert.equal(button.disabled, false);
}

async function type(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector);
  assert.ok(input);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submitSignUp(): Promise<{ language?: string }> {
  let account = {};
  const service = await import('../../services/auth.service');
  const spy = spyOn(service, 'signUpWithEmail').mockImplementation(async (input: never) => {
    account = input;
  });
  try {
    await type('#email', 'owner@example.test');
    await type('#password', 'secret-password');
    await type('#confirm-password', 'secret-password');
    await act(async () =>
      document
        .querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    );
  } finally {
    spy.mockRestore();
  }
  return account;
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/register',
    pretendToBeVisual: true,
  });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  Object.defineProperty(window, '__ITSAPLAN_ENV__', {
    value: { apiUrl: 'https://example.test', privacyUrl: '', termsUrl: '' },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  restore?.();
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('AuthRegisterForm', () => {
  it('shows a provider refusal when password sign-in is off', async () => {
    await render(false);
    assert.equal(document.querySelector('input[type="password"]'), null);

    await signInWithProvider();

    assert.equal(
      document.querySelector('[role="alert"]')?.textContent,
      auth.errors.tooManyRequests,
    );
  });

  it('shows the same refusal once above the submit button when password sign-in is on', async () => {
    await render(true);
    assert.ok(document.querySelector('input[type="password"]'));

    await signInWithProvider();

    const errors = document.querySelectorAll('[role="alert"]');
    assert.equal(errors.length, 1);
    assert.equal(errors[0]?.textContent, auth.errors.tooManyRequests);
    const submit = document.querySelector('button[type="submit"]');
    assert.ok(submit);
    assert.ok(
      errors[0]!.compareDocumentPosition(submit) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('asks the first account for its language and signs up in it', async () => {
    await render(true, false);
    assert.equal(document.querySelector('#language')?.textContent, 'English');

    assert.deepEqual(await submitSignUp(), {
      email: 'owner@example.test',
      password: 'secret-password',
      language: 'en',
    });
  });

  it('leaves the language of any other account to its browser', async () => {
    await render(true);
    assert.equal(document.querySelector('#language'), null);

    assert.equal((await submitSignUp()).language, undefined);
  });
});
