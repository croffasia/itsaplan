import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../messages/en/common.json';
import issue from '../../../../messages/en/issue.json';
import RunnerQueueRunLoader from './RunnerQueueRunLoader';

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
      value: async () => Response.json({ error: 'Unavailable' }, { status }),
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

async function renderLoader() {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ common, issue }} timeZone="UTC">
          <RunnerQueueRunLoader api="/projects/team.RUN" runId={1}>
            {(run) => run.agentName}
          </RunnerQueueRunLoader>
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
}

it('offers a retry when the session cannot be read, instead of calling it missing', async () => {
  status = 500;

  await renderLoader();

  const text = document.body.textContent ?? '';
  assert.ok(text.includes(common.loadFailed.title));
  assert.ok(!text.includes(issue.agentRuns.runNotFound));
});

for (const answer of [400, 403, 404]) {
  it(`calls the session missing when the queue answers ${answer}`, async () => {
    status = answer;

    await renderLoader();

    assert.ok(document.body.textContent?.includes(issue.agentRuns.runNotFound));
  });
}
