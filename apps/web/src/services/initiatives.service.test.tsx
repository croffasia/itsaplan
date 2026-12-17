import assert from 'node:assert/strict';
import { afterEach, beforeEach, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { JSDOM } from 'jsdom';
import { useInitiativeGroupsQuery } from './initiatives.service';
import type { InitiativeGroup, InitiativeGrouping } from '@/lib/api/endpoints/initiatives';

let root: Root;
let dom: JSDOM;
let client: QueryClient;
let shown: string[] | undefined;
let descriptors: Map<string, PropertyDescriptor | undefined>;
let answers: ((groups: InitiativeGroup[]) => void)[];

function Harness({ grouping, search }: { grouping: InitiativeGrouping; search?: string }) {
  const scope = { kind: 'project', projectKey: 'MKT' } as const;
  shown = useInitiativeGroupsQuery(scope, grouping, { search }, 25).data?.map((g) => g.key);
  return null;
}

const render = (grouping: InitiativeGrouping, search?: string) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Harness grouping={grouping} search={search} />
      </QueryClientProvider>,
    ),
  );

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const answer = (key: string) =>
  act(async () => {
    answers.shift()!([{ key, items: [], total: 0 }]);
    while (client.isFetching() > 0) await tick();
    await tick();
  });

beforeEach(async () => {
  descriptors = new Map(
    ['window', 'document', 'navigator', 'IS_REACT_ACT_ENVIRONMENT', 'fetch'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  answers = [];
  const fetch = () =>
    new Promise<Response>((resolve) => answers.push((groups) => resolve(Response.json(groups))));
  dom = new JSDOM('<div id="root"></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
    fetch: { configurable: true, value: fetch },
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(() => {
  act(() => root.unmount());
  client.clear();
  dom.window.close();
  for (const [name, descriptor] of descriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

it('keeps the groups on screen while a filter loads, never under another grouping', async () => {
  await render('label');
  await answer('4,9');
  assert.deepEqual(shown, ['4,9']);

  await render('label', 'launch');
  assert.deepEqual(shown, ['4,9']);
  await answer('4');

  await render('status', 'launch');
  assert.equal(shown, undefined);
  await answer('active');
  assert.deepEqual(shown, ['active']);
});
