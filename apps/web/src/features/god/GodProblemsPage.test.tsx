import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { InstanceProblem } from '@/lib/api/endpoints/god';
import god from '../../../messages/en/god.json';
import sections from '../../../messages/en/sections.json';
import common from '../../../messages/en/common.json';

// The Problems section lists each configuration problem with what it exposes and how to fix it,
// and says so when there is none.

const labels = god.problems;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originals: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let problems: InstanceProblem[];

const settle = async () => {
  for (let i = 0; i < 10; i++) await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
};

const text = () => document.body.textContent ?? '';

async function render() {
  const { default: GodProblemsPage } = await import('./GodProblemsPage');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ god, sections, common }} timeZone="UTC">
          <GodProblemsPage />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await settle();
}

beforeEach(async () => {
  dom = new JSDOM('<div id="root"></div>', {
    url: 'https://planner.test/god/problems',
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
    Event: dom.window.Event,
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
  problems = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const { pathname } = new URL(String(input));
    if (pathname === '/god/problems') return Response.json(problems);
    return Response.json(null);
  }) as typeof fetch;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

it('lists each problem with its severity and how to fix it', async () => {
  problems = [
    { key: 'exampleAuthSecret', severity: 'critical' },
    { key: 'exampleStorageSecret', severity: 'warning' },
  ];

  await render();

  const titles = [...document.querySelectorAll('h3')].map((el) => el.textContent);
  assert.deepEqual(titles, [labels.exampleAuthSecret.title, labels.exampleStorageSecret.title]);
  assert.ok(text().includes(labels.severity.critical));
  assert.ok(text().includes(labels.severity.warning));
  assert.ok(text().includes('openssl rand -base64 32'));
  assert.ok(text().includes('DELETE FROM jwks;'));
  assert.ok(!text().includes(labels.exampleDatabasePassword.title));
  assert.ok(!text().includes(labels.noneTitle));
});

it('names the variable to change in a code element', async () => {
  problems = [{ key: 'exampleDatabasePassword', severity: 'warning' }];

  await render();

  const code = [...document.querySelectorAll('code')].map((el) => el.textContent);
  assert.ok(code.includes('POSTGRES_PASSWORD'));
  assert.ok(code.includes('openssl rand -hex 32'));
});

it('says there is no problem when the list is empty', async () => {
  await render();

  assert.ok(text().includes(labels.noneTitle));
  assert.equal(document.querySelectorAll('h3').length, 0);
});
