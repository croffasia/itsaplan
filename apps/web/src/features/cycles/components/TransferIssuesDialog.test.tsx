import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import { toast, type ToastT } from 'sonner';
import type { Cycle } from '@/lib/api/endpoints/cycles';
import { qk } from '@/services/queryKeys';
import common from '../../../../messages/en/common.json';
import cycles from '../../../../messages/en/cycles.json';

const replaced = [
  'window',
  'document',
  'navigator',
  'Node',
  'NodeFilter',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'SVGElement',
  'ShadowRoot',
  'Event',
  'CustomEvent',
  'MutationObserver',
  'ResizeObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
];

type Spy = { mockImplementation: (impl: () => unknown) => Spy; mockRestore: () => void };
const { spyOn } = createRequire(import.meta.url)('bun:test') as {
  spyOn: (target: object, method: string) => Spy;
};

const cycle = {
  id: 7,
  name: 'Sprint 4',
  projectId: 1,
  teamId: null,
  startDate: '2026-03-02',
  endDate: '2026-03-15',
} as unknown as Cycle;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let session: Spy;
let posts: string[];
let closed: number;

const errorToasts = () =>
  toast
    .getToasts()
    .filter((one): one is ToastT => !('dismiss' in one) && one.type === 'error')
    .map((one) => one.title);

async function api(input: RequestInfo | URL, init?: RequestInit) {
  const path = new URL(String(input)).pathname;
  if (init?.method === 'POST') {
    posts.push(path);
    return Response.json({ error: 'The target cycle has finished' }, { status: 409 });
  }
  return Response.json([]);
}

beforeEach(async () => {
  descriptors = new Map(
    replaced.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost', pretendToBeVisual: true });
  Object.defineProperty(dom.window, 'matchMedia', {
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  const own: Record<string, unknown> = {
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    cancelAnimationFrame: dom.window.cancelAnimationFrame.bind(dom.window),
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    fetch: api,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const name of replaced) {
    const value = own[name] ?? dom.window[name as keyof typeof dom.window];
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  window.__ITSAPLAN_ENV__ = { apiUrl: 'http://api.test', privacyUrl: '', termsUrl: '' };
  posts = [];
  closed = 0;
  toast.dismiss();

  client = new QueryClient({
    // The rule of the app's MutationCache (components/providers.tsx).
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) => {
        if (!mutation.meta?.suppressErrorToast) toast.error(error.message);
      },
    }),
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
  client.setQueryData(qk.plannedCycles('eng.RUN'), []);
  const auth = await import('@/lib/auth-client');
  session = spyOn(auth, 'useSession').mockImplementation(() => ({
    data: null,
    isPending: false,
    error: null,
  }));
  const { createRoot } = await import('react-dom/client');
  const { default: TransferIssuesDialog } = await import('./TransferIssuesDialog');
  root = createRoot(document.getElementById('root')!);
  await act(async () =>
    root.render(
      <AppRouterContext.Provider value={{ push() {}, prefetch() {} } as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common, cycles }}>
            <TransferIssuesDialog
              cycle={cycle}
              source={{ projectKey: 'eng.RUN' }}
              onClose={() => closed++}
            />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  session.mockRestore();
  toast.dismiss();
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('reports a refused transfer in one toast and keeps the dialog open', async () => {
  const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (one) => one.textContent === cycles.transfer.submit,
  );
  assert.ok(button);
  await act(async () => {
    button.click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  assert.deepEqual(posts, ['/cycles/7/transfer']);
  assert.deepEqual(errorToasts(), ['The target cycle has finished']);
  assert.equal(closed, 0);
});
