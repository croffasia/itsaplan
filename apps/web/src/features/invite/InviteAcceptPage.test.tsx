import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { JSDOM } from 'jsdom';
import common from '../../../messages/en/common.json';
import invite from '../../../messages/en/invite.json';
import meta from '../../../messages/en/meta.json';

const token = '00000000-0000-4000-8000-000000000001';
const globals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'fetch',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
let originals: Map<string, PropertyDescriptor | undefined>;
let dom: JSDOM;
let root: Root;
let client: QueryClient;
let status: number;
let reads: number;

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', {
    url: 'https://example.test/invite/' + token,
  });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async () => {
        reads++;
        return Response.json({ error: 'Unavailable' }, { status });
      },
    },
  });
  reads = 0;
  client = new QueryClient();
});

afterEach(async () => {
  act(() => root?.unmount());
  client.clear();
  // useDocumentTitle still answers the change of the title.
  await new Promise((resolve) => setTimeout(resolve, 0));
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderPage() {
  const { default: InviteAcceptPage } = await import('./InviteAcceptPage');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  await act(async () => {
    root.render(
      <AppRouterContext.Provider value={router as never}>
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, invite, meta }} timeZone="UTC">
            <InviteAcceptPage token={token} />
          </NextIntlClientProvider>
        </QueryClientProvider>
      </AppRouterContext.Provider>,
    );
  });
  for (let tick = 0; tick < 5; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
}

it('offers a retry when the invite cannot be read, instead of calling the link invalid', async () => {
  status = 503;

  await renderPage();

  const text = document.body.textContent ?? '';
  assert.ok(text.includes(common.loadFailed.title));
  assert.ok(!text.includes(invite.notFoundSubtitle));
  assert.ok(
    [...document.querySelectorAll('button')].some(
      (button) => button.textContent === common.loadFailed.retry,
    ),
  );
});

it('reads the invite again when the retry is clicked', async () => {
  status = 503;
  await renderPage();
  assert.equal(reads, 1);

  const retry = [...document.querySelectorAll('button')].find(
    (button) => button.textContent === common.loadFailed.retry,
  );
  await act(async () => retry!.click());

  assert.equal(reads, 2);
});

for (const answer of [400, 404]) {
  it(`calls a link the API answers ${answer} invalid`, async () => {
    status = answer;

    await renderPage();

    assert.ok(document.body.textContent?.includes(invite.notFoundSubtitle));
  });
}
