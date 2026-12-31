import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import type { ComponentType } from 'react';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../../messages/en/common.json';
import teams from '../../../../../messages/en/teams.json';
import WorkspaceDiscordSection from './WorkspaceDiscordSection';
import WorkspaceEmailSection from './WorkspaceEmailSection';
import WorkspaceSlackSection from './WorkspaceSlackSection';
import WorkspaceTelegramSection from './WorkspaceTelegramSection';

// The sections of the workspace settings that read one settings object before their form.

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

beforeEach(async () => {
  originals = new Map(
    globals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.assign(dom.window, { __ITSAPLAN_ENV__: { apiUrl: 'http://api.test' } });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    HTMLElement: { configurable: true, value: dom.window.HTMLElement },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: {
      configurable: true,
      value: async () => Response.json({ error: 'Unavailable' }, { status: 500 }),
    },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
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

const sections: [string, ComponentType<{ workspaceId: number }>][] = [
  ['email', WorkspaceEmailSection],
  ['Telegram', WorkspaceTelegramSection],
  ['Slack', WorkspaceSlackSection],
  ['Discord', WorkspaceDiscordSection],
];

for (const [name, Section] of sections) {
  it(`says the ${name} settings could not be loaded instead of loading forever`, async () => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ common, teams }} timeZone="UTC">
            <Section workspaceId={1} />
          </NextIntlClientProvider>
        </QueryClientProvider>,
      ),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

    assert.ok(document.body.textContent?.includes(common.loadFailed.title));
  });
}
