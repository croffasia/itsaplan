import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import teams from '../../../../messages/en/teams.json';

// The URL field warns when the slug is the previous one of another team or workspace.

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
let asked: string[];

beforeEach(() => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  asked = [];
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async (input: string | URL | Request) => {
        const path = new URL(String(input)).pathname;
        asked.push(path);
        return Response.json({ redirects: path === '/slugs/ops' });
      },
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

async function renderField(value: string, own: (string | null)[]) {
  const { default: TeamSlugField } = await import('./TeamSlugField');
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ teams }} timeZone="UTC">
          <TeamSlugField
            id="slug"
            value={value}
            invalid={false}
            hint="hint"
            own={own}
            onChange={() => {}}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    );
  });
  // Past the pause the field waits for before it asks.
  for (let tick = 0; tick < 25; tick++) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  }
  return document.getElementById('slug-hint')!.textContent;
}

it('warns when another team or workspace redirects from the slug', async () => {
  assert.equal(await renderField('ops', ['acme', null]), teams.info.slugRedirects);
});

it('shows the hint for a slug nobody redirects from', async () => {
  assert.equal(await renderField('ops-team', ['acme', null]), 'hint');
});

it('does not ask about the slugs of the team or workspace it edits', async () => {
  assert.equal(await renderField('ops', ['acme', 'ops']), 'hint');
  assert.deepEqual(asked, []);
});
