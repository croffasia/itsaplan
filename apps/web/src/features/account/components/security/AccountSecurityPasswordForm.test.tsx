import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { toast, type ToastT } from 'sonner';
import account from '../../../../../messages/en/account.json';
import auth from '../../../../../messages/en/auth.json';
import common from '../../../../../messages/en/common.json';

const globals = [
  'window',
  'document',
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

type Spy = { mockImplementation: (impl: () => unknown) => Spy; mockRestore: () => void };
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => Spy;
};

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let spy: Spy;

const errorToasts = () =>
  toast.getToasts().filter((one): one is ToastT => !('dismiss' in one) && one.type === 'error');

async function fill(id: string, value: string) {
  const field = document.getElementById(id) as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
      field,
      value,
    );
    field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: 'https://example.test/account/security' });
  for (const name of globals) {
    if (name in dom.window)
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
  }
  Object.defineProperties(globalThis, {
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  dom.window.__ITSAPLAN_ENV__ = { apiUrl: 'https://example.test', privacyUrl: '', termsUrl: '' };
  toast.dismiss();
  client = new QueryClient({
    // The rule of the app's MutationCache (components/providers.tsx).
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (!mutation.meta?.suppressErrorToast) toast.error(error.message);
      },
    }),
    defaultOptions: { mutations: { retry: false } },
  });
  const sdk = await import('@/lib/auth-client');
  spy = spyOn(sdk, 'changePassword').mockImplementation(async () => ({
    data: null,
    error: { message: 'Invalid password', status: 400, statusText: 'BAD_REQUEST' },
  }));
  const { createRoot } = await import('react-dom/client');
  const { default: PasswordForm } = await import('./AccountSecurityPasswordForm');
  root = createRoot(document.getElementById('root')!);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ account, auth, common }} timeZone="UTC">
          <PasswordForm />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  spy.mockRestore();
  toast.dismiss();
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('shows a refused password change once, in the form', async () => {
  await fill('current-password', 'wrong-password');
  await fill('new-password', 'new-password-123');
  await fill('confirm-password', 'new-password-123');
  await act(async () => {
    document.querySelector<HTMLFormElement>('form')!.requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  assert.ok(document.body.textContent?.includes('Invalid password'));
  assert.deepEqual(errorToasts(), []);
});
