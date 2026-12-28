import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import * as auth from '@/lib/auth-client';
import { qk } from '@/services/queryKeys';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import type { FilterSet } from '@/utils/filters';
import common from '../../../messages/en/common.json';
import filters from '../../../messages/en/filters.json';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mockReturnValue(value: unknown): { mockRestore(): void } };

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'DocumentFragment',
  'Element',
  'HTMLElement',
  'HTMLFormElement',
  'MutationObserver',
  'getComputedStyle',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

// A project without the user, the label and the custom field the conditions name.
const project = {
  project: { ref: 'P' },
  columns: [],
  assignees: [],
  issueTypes: [],
  labels: [],
  labelGroups: [],
  plannedCycles: [],
  issues: [],
} as unknown as ProjectDetail;

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let restoreSession: () => void;
let changes: FilterSet[];

async function render(set: FilterSet) {
  // Radix selects its layout effect when first imported and needs the DOM to be ready.
  const { default: FilterBar } = await import('./FilterBar');
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider
          locale="en"
          messages={{ common, filters }}
          timeZone="UTC"
          onError={() => {}}
        >
          <FilterBar
            filters={set}
            onChange={(next) => changes.push(next)}
            project={project}
            customFields={[]}
          />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

function clearButton() {
  return [...document.querySelectorAll('button')].find(
    (b) => b.textContent === common.clearFilters,
  );
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  for (const name of replacedGlobals) {
    if (name in dom.window) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        value: dom.window[name as keyof typeof dom.window],
      });
    }
  }
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', {
    configurable: true,
    value: true,
  });
  // A real session would remove its storage listener after the DOM is gone.
  const session = spyOn(auth, 'useSession').mockReturnValue({
    data: null,
    isPending: false,
    error: null,
  });
  restoreSession = () => session.mockRestore();
  client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  client.setQueryData(qk.initiativeOptions(project.project.ref, {}), []);
  changes = [];

  const { createRoot } = await import('react-dom/client');
  const rootElement = document.querySelector('#root');
  assert.ok(rootElement);
  root = createRoot(rootElement);
});

afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  restoreSession();
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('FilterBar', () => {
  it('offers no clear button without a condition', async () => {
    await render({ conditions: [] });
    assert.equal(clearButton(), undefined);
  });

  it('clears conditions on a user, a label and a field that no longer exist', async () => {
    await render({
      conditions: [
        { id: 'a', field: 'assignee', op: 'is', values: ['removed-user'] },
        { id: 'b', field: 'labels', op: 'is', values: [99] },
        { id: 'c', field: 'cf:42', op: 'is', values: [1] },
      ],
    });
    // The deleted field has no pill; the other two can still be removed one by one.
    assert.equal(document.querySelectorAll(`button[title="${filters.remove}"]`).length, 2);

    const clear = clearButton();
    assert.ok(clear);
    act(() => clear.click());
    assert.deepEqual(changes, [{ conditions: [] }]);
  });

  it('keeps a title filter editable when initiatives are switched off', async () => {
    await render({
      conditions: [{ id: 'a', field: 'initiativeTitle', op: 'contains', values: ['Operations'] }],
    });
    assert.ok(document.body.textContent?.includes(filters.operators.contains));
    assert.equal(document.querySelector('[role="combobox"]'), null);
    const input = document.querySelector<HTMLInputElement>(
      `input[aria-label="${filters.fields.initiativeTitle}"]`,
    );
    assert.equal(input?.value, 'Operations');
    act(() =>
      document.querySelector<HTMLButtonElement>(`button[title="${filters.remove}"]`)!.click(),
    );
    assert.deepEqual(changes.at(-1), { conditions: [] });
  });

  for (const op of ['contains', 'is_set'] as const) {
    it(`can remove a title condition stored with ${op} and no values`, async () => {
      await render({
        conditions: [{ id: 'a', field: 'initiativeTitle', op }],
      } as FilterSet);
      act(() =>
        document.querySelector<HTMLButtonElement>(`button[title="${filters.remove}"]`)!.click(),
      );
      assert.deepEqual(changes.at(-1), { conditions: [] });
    });
  }

  it('names an initiative the project does not list', async () => {
    client.setQueryData(qk.initiativeOptions(project.project.ref, { include: [12] }), [
      { id: 12, title: 'Launch', status: 'active', teamId: 1 },
    ]);
    await render({ conditions: [{ id: 'a', field: 'initiative', op: 'is', values: [12] }] });
    assert.ok(document.body.textContent?.includes('Launch'));
  });

  const byAssignee = (id: string): FilterSet['conditions'][number] => ({
    id,
    field: 'assignee',
    op: 'is',
    values: [id],
  });

  for (const { name, set, shown } of [
    {
      name: 'no match choice for one condition',
      set: { conditions: [byAssignee('a')] },
      shown: null,
    },
    {
      name: 'match all for two conditions',
      set: { conditions: [byAssignee('a'), byAssignee('b')] },
      shown: filters.match.all,
    },
    {
      name: 'match any when the set says so',
      set: { match: 'any', conditions: [byAssignee('a'), byAssignee('b')] },
      shown: filters.match.any,
    },
  ] satisfies { name: string; set: FilterSet; shown: string | null }[]) {
    it(`offers ${name}`, async () => {
      await render(set);
      const match = document.querySelector(`[aria-label="${filters.match.label}"]`);
      assert.equal(match?.textContent ?? null, shown);
    });
  }

  it('keeps match any when a condition is removed', async () => {
    await render({ match: 'any', conditions: [byAssignee('a'), byAssignee('b'), byAssignee('c')] });
    const remove = document.querySelector<HTMLButtonElement>(`button[title="${filters.remove}"]`);
    assert.ok(remove);
    act(() => remove.click());
    assert.equal(changes[0].match, 'any');
    assert.equal(changes[0].conditions.length, 2);
  });
});
