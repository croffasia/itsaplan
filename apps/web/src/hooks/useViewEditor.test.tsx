import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { View } from '@/lib/api/endpoints/views';
import { EMPTY_FILTER_SET, type FilterCondition, type FilterSet } from '@/utils/filters';
import { useBoardsQuery, useCreateBoard, useUpdateBoard } from '@/services/boards.service';
import { useViewsQuery } from '@/services/views.service';
import { qk } from '@/services/queryKeys';
import { normalizeSavedDisplay } from '@/utils/viewSettings';
import { useViewEditor } from './useViewEditor';

const FILTERS_KEY = 'planner_view_filters';
const replacedGlobals = ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'] as const;

const mine: FilterCondition = { id: 'a', field: 'assignee', op: 'is', values: ['user-1'] };
const urgent: FilterCondition = { id: 'b', field: 'priority', op: 'is', values: ['urgent'] };
const bugs: FilterCondition = { id: 'c', field: 'type', op: 'is', values: [3] };

const view: View = {
  id: 7,
  projectId: 1,
  name: 'Bugs',
  icon: null,
  filters: { conditions: [bugs] },
  display: normalizeSavedDisplay({ layout: 'table' }),
  position: 0,
  shareToken: null,
  shareExtended: false,
  isPrivate: false,
  shareExpiresAt: null,
  favorite: false,
  hidden: false,
  createdAt: '2026-01-01T00:00:00Z',
};
// A view that matches any of its two conditions, which no ad-hoc condition folds into.
const anyView: View = { ...view, id: 8, filters: { match: 'any', conditions: [bugs, mine] } };
const onDeletedField: FilterCondition = { id: 'e', field: 'cf:42', op: 'is', values: [2] };
const staleView: View = {
  ...view,
  id: 9,
  filters: { match: 'any', conditions: [bugs, onDeletedField] },
};
const views = [view, anyView, staleView];

let dom: JSDOM;
let root: Root;
let client: QueryClient;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let originalFetch: typeof fetch;
let selections: (number | null)[];
let editor: ReturnType<typeof useViewEditor>;

type Tab = { projectKey: string; activeViewId: number | null; fields?: { id: number }[] | null };

function EditorProbe({ projectKey, activeViewId, fields = null }: Tab) {
  editor = useViewEditor(
    projectKey,
    views,
    activeViewId,
    (id) => selections.push(id),
    true,
    fields,
  );
  return null;
}

function render(tab: Tab, mountKey = 'probe') {
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{}} onError={() => {}}>
          <EditorProbe key={mountKey} {...tab} />
        </NextIntlClientProvider>
      </QueryClientProvider>,
    ),
  );
}

// A new probe instance, as after a reload: nothing carries over but localStorage.
function remount(tab: Tab) {
  render(tab, String(Math.random()));
}

// A condition without its id, which the merge re-keys.
function strip({ id: _id, ...condition }: FilterCondition) {
  return condition;
}

function stored() {
  return JSON.parse(localStorage.getItem(FILTERS_KEY) ?? 'null');
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    localStorage: { configurable: true, value: dom.window.localStorage },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  selections = [];
  originalFetch = globalThis.fetch;
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const { createRoot } = await import('react-dom/client');
  const rootElement = document.querySelector('#root');
  assert.ok(rootElement);
  root = createRoot(rootElement);
});

afterEach(async () => {
  // Drain queued mutation notifications before removing the test window.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  act(() => root.unmount());
  client.clear();
  globalThis.fetch = originalFetch;
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useViewEditor filters', () => {
  it('opens a tab with the filters it had before a reload', () => {
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeFilters({ conditions: [mine] }));

    remount({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, { conditions: [mine] });
    assert.equal(editor.showFilters, true);
  });

  it('keeps one set for each tab of each project', () => {
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeFilters({ conditions: [mine] }));
    render({ projectKey: 'P', activeViewId: 7 });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
    act(() => editor.changeFilters({ conditions: [urgent] }));
    // The view's own conditions still apply behind the ad-hoc ones.
    assert.deepEqual(
      editor.effectiveFilters.conditions.map((c) => c.field),
      ['type', 'priority'],
    );

    render({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, { conditions: [mine] });
    render({ projectKey: 'P', activeViewId: 7 });
    assert.deepEqual(editor.filters, { conditions: [urgent] });
    render({ projectKey: 'Q', activeViewId: null });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
  });

  for (const { tab, effective } of [
    { tab: null, effective: { match: 'any', conditions: [mine, urgent] } },
    {
      tab: 7,
      effective: { match: 'any', conditions: [mine, urgent], and: { conditions: [bugs] } },
    },
  ] as const) {
    it(`filters the ${tab == null ? 'All' : 'view'} tab by any ad-hoc condition`, () => {
      render({ projectKey: 'P', activeViewId: tab });
      act(() => editor.changeFilters({ match: 'any', conditions: [mine, urgent] }));
      assert.deepEqual(
        { ...editor.effectiveFilters, conditions: editor.effectiveFilters.conditions.map(strip) },
        { ...effective, conditions: effective.conditions.map(strip) },
      );
    });
  }

  it('removes the stored set once the filters are cleared', () => {
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeFilters({ conditions: [mine] }));
    act(() => editor.changeFilters(EMPTY_FILTER_SET));
    assert.deepEqual(stored(), { P: {} });

    remount({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
  });

  it('stores nothing while a draft is edited, and Cancel brings the stored set back', () => {
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeFilters({ conditions: [mine] }));
    act(() => editor.beginNewView());
    act(() => editor.changeFilters({ conditions: [...editor.filters.conditions, urgent] }));
    assert.deepEqual(stored(), { P: { all: { conditions: [mine] } } });

    act(() => editor.cancelEdits());
    assert.deepEqual(editor.filters, { conditions: [mine] });
  });

  it('edits the conditions the screen reads, not the ones the tab passes', () => {
    const asStored = { ...view, filters: { conditions: [{ ...bugs, values: [99] }] } };

    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.beginEditView(asStored));

    assert.deepEqual(editor.filters.conditions.map(strip), [strip(bugs)]);
  });

  for (const board of [false, true]) {
    it(`selects the new ${board ? 'board' : 'view'} before the list refreshes`, async () => {
      const key = board ? qk.boards : qk.views('P');
      const list = Promise.withResolvers<Response>();
      const created = { ...view, id: 10, name: 'Urgent', filters: { conditions: [urgent] } };
      globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) =>
        init?.method === 'POST' ? Response.json(created) : list.promise) as typeof fetch;
      client.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
      client.setQueryData(key, [anyView, view]);
      let create!: ReturnType<typeof useCreateBoard>;
      function Tabs() {
        const project = useViewsQuery(board ? null : 'P');
        const boards = useBoardsQuery(board);
        create = useCreateBoard();
        editor = useViewEditor(
          board ? 'boards' : 'P',
          (board ? boards.data : project.data) ?? [],
          null,
          (id) => selections.push(id),
          true,
          null,
        );
        return null;
      }
      act(() =>
        root.render(
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" messages={{}} onError={() => {}}>
              <Tabs />
            </NextIntlClientProvider>
          </QueryClientProvider>,
        ),
      );
      if (board) {
        await act(async () => {
          const saved = await create.mutateAsync({
            name: created.name,
            teamIds: [],
            projectIds: [1],
          });
          selections.push(saved.id);
        });
      } else {
        act(() => editor.beginNewView());
        act(() => {
          editor.setDraftName(created.name);
          editor.changeFilters(created.filters);
        });
        await act(async () => editor.saveEdits());
      }
      assert.deepEqual(selections, [created.id]);
      assert.equal(client.getQueryState(key)?.fetchStatus, 'fetching');
      const tabs = client.getQueryData<View[]>(key)!;
      assert.deepEqual(
        tabs.map((t) => t.id),
        [anyView.id, view.id, created.id],
      );
      assert.deepEqual(tabs.at(-1)?.filters, created.filters);
      list.resolve(Response.json(tabs));
    });

    it(`reopens the saved ${board ? 'board' : 'view'} while the list refreshes`, async () => {
      const key = board ? qk.boards : qk.views('P');
      const list = Promise.withResolvers<Response>();
      let reads = 0;
      globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PATCH')
          return Response.json({ ...view, ...JSON.parse(String(init.body)) });
        reads++;
        return list.promise;
      }) as typeof fetch;
      client.setDefaultOptions({ queries: { staleTime: Infinity, retry: false } });
      client.setQueryData(key, [anyView, view]);
      function Tabs() {
        const project = useViewsQuery(board ? null : 'P');
        const boards = useBoardsQuery(board);
        const update = useUpdateBoard();
        editor = useViewEditor(
          board ? 'boards' : 'P',
          (board ? boards.data : project.data) ?? [],
          view.id,
          () => {},
          true,
          null,
          board ? (id, patch) => update.mutateAsync({ id, patch }) : undefined,
        );
        return null;
      }
      await act(async () =>
        root.render(
          <QueryClientProvider client={client}>
            <NextIntlClientProvider locale="en" messages={{}} onError={() => {}}>
              <Tabs />
            </NextIntlClientProvider>
          </QueryClientProvider>,
        ),
      );
      act(() => editor.beginEditView(editor.activeView!));
      act(() => {
        editor.setDraftName('My urgent work');
        editor.changeFilters({ conditions: [urgent] });
      });
      await act(async () => {
        await editor.saveEdits();
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      assert.equal(reads, 1);
      act(() => editor.beginEditView(editor.activeView!));
      assert.equal(editor.draftName, 'My urgent work');
      assert.deepEqual(editor.filters.conditions.map(strip), [strip(urgent)]);
      list.resolve(Response.json(client.getQueryData(key)));
    });
  }

  it('moves the stored set into the view on Save', async () => {
    const patches: unknown[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const patch = JSON.parse(String(init?.body));
      patches.push(patch);
      return Response.json({ ...view, ...patch });
    }) as typeof fetch;

    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.changeFilters({ conditions: [urgent] }));
    act(() => editor.beginEditView(view));
    await act(() => editor.saveEdits());

    const saved = (patches[0] as { filters: { conditions: FilterCondition[] } }).filters;
    assert.deepEqual(
      saved.conditions.map((c) => c.field),
      ['type', 'priority'],
    );
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
    assert.deepEqual(stored(), { P: {} });
  });

  it('keeps ad-hoc filters out of an edit they do not fold into, and back after Save', async () => {
    const patches: unknown[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const patch = JSON.parse(String(init?.body));
      patches.push(patch);
      return Response.json({ ...anyView, ...patch });
    }) as typeof fetch;

    render({ projectKey: 'P', activeViewId: 8 });
    act(() => editor.changeFilters({ conditions: [urgent] }));
    act(() => editor.beginEditView(anyView));
    // (bugs or mine) and urgent is no single list: the edit holds the view's own set.
    assert.equal(editor.filters.match, 'any');
    assert.deepEqual(
      editor.filters.conditions.map((c) => c.field),
      ['type', 'assignee'],
    );
    await act(() => editor.saveEdits());

    const saved = (patches[0] as { filters: FilterSet }).filters;
    assert.equal(saved.match, 'any');
    assert.deepEqual(
      saved.conditions.map((c) => c.field),
      ['type', 'assignee'],
    );
    assert.deepEqual(editor.filters, { conditions: [urgent] });
  });

  it('ignores stored data it cannot read', () => {
    localStorage.setItem(FILTERS_KEY, '{not json');
    render({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);

    localStorage.setItem(
      FILTERS_KEY,
      JSON.stringify({
        P: {
          all: {
            conditions: [
              mine,
              null,
              { id: 'x', field: 'no-such-field', op: 'is', values: ['a'] },
              { id: 'y', field: 'priority', op: 'is', values: 'urgent' },
              { id: 'z', field: 'cf:4', op: 'matches', values: ['a'] },
              { id: 'w', field: 'cf:4', op: 'contains', values: [{ text: 'a' }] },
            ],
          },
          7: 'not a set',
        },
      }),
    );
    remount({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, { conditions: [mine] });
    render({ projectKey: 'P', activeViewId: 7 });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
  });

  it('drops a stored condition on a deleted custom field once the fields are known', () => {
    const onField: FilterCondition = { id: 'd', field: 'cf:7', op: 'is', values: [1] };
    const set = { conditions: [mine, onField, onDeletedField] };
    localStorage.setItem(FILTERS_KEY, JSON.stringify({ P: { all: set, 7: set } }));
    const fields = [{ id: 7 }];

    // Fields not loaded yet: nothing can be told apart, so nothing is dropped.
    render({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.filters, set);
    render({ projectKey: 'P', activeViewId: null, fields });
    assert.deepEqual(editor.filters, { conditions: [mine, onField] });
    assert.deepEqual(
      editor.effectiveFilters.conditions.map((c) => c.field),
      ['assignee', 'cf:7'],
    );

    // Fields already known when another tab loads its stored set.
    render({ projectKey: 'P', activeViewId: 7, fields });
    assert.deepEqual(editor.filters, { conditions: [mine, onField] });

    // The next change stores the set without it.
    act(() => editor.changeFilters({ conditions: [onField] }));
    assert.deepEqual(stored().P[7], { conditions: [onField] });
  });
  it('drops a deleted custom field from the saved view before combining filters', () => {
    render({ projectKey: 'P', activeViewId: staleView.id });
    act(() => editor.changeFilters({ conditions: [urgent] }));
    assert.ok(editor.effectiveFilters.and);

    render({ projectKey: 'P', activeViewId: staleView.id, fields: [] });
    assert.equal(editor.effectiveFilters.and, undefined);
    assert.equal(editor.effectiveFilters.match, undefined);
    assert.deepEqual(editor.effectiveFilters.conditions.map(strip), [bugs, urgent].map(strip));

    act(() => editor.beginEditView(staleView));
    assert.deepEqual(editor.filters.conditions.map(strip), [bugs, urgent].map(strip));
  });

  it('reads the fields against the set of the project they belong to', () => {
    const inP: FilterCondition = { id: 'p', field: 'cf:7', op: 'is', values: [1] };
    const inQ: FilterCondition = { id: 'q', field: 'cf:9', op: 'is', values: [1] };
    localStorage.setItem(
      FILTERS_KEY,
      JSON.stringify({ P: { all: { conditions: [inP] } }, Q: { all: { conditions: [inQ] } } }),
    );
    render({ projectKey: 'P', activeViewId: null, fields: [{ id: 7 }] });
    assert.deepEqual(editor.filters, { conditions: [inP] });

    // Q's fields are already known when its set loads: P's set, still live in that
    // commit, must not be what is kept.
    render({ projectKey: 'Q', activeViewId: null, fields: [{ id: 9 }] });
    assert.deepEqual(editor.filters, { conditions: [inQ] });
    assert.deepEqual(stored(), {
      P: { all: { conditions: [inP] } },
      Q: { all: { conditions: [inQ] } },
    });
  });

  for (const action of ['new', 'duplicate', 'edit']) {
    it(`waits for the target tab before saving (${action})`, async () => {
      const requests: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push(`${init?.method} ${new URL(String(input)).pathname}`);
        return Response.json(anyView);
      }) as typeof fetch;
      render({ projectKey: 'P', activeViewId: view.id });
      act(() => {
        if (action === 'new') editor.beginNewView();
        else if (action === 'duplicate') editor.beginDuplicate(anyView, 'Copy');
        else editor.beginEditView(anyView);
      });
      const target = action === 'edit' ? anyView.id : null;
      assert.deepEqual(selections, [target]);
      await act(() => editor.saveEdits());
      assert.deepEqual(requests, []);
      assert.equal(editor.editing, false);

      render({ projectKey: 'P', activeViewId: target });
      assert.equal(editor.editing, true);
      const conditions = action === 'new' ? [bugs] : [bugs, mine];
      assert.deepEqual(editor.filters.conditions.map(strip), conditions.map(strip));
      if (action === 'new') act(() => editor.setDraftName('New'));
      await act(() => editor.saveEdits());
      assert.deepEqual(requests, [action === 'edit' ? 'PATCH /views/8' : 'POST /projects/P/views']);
    });
  }

  it('drops an interrupted duplicate when another project opens its All tab', () => {
    render({ projectKey: 'P', activeViewId: view.id });
    act(() => editor.beginDuplicate(anyView, 'Copy'));
    render({ projectKey: 'Q', activeViewId: null });
    assert.equal(editor.editing, false);
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
    render({ projectKey: 'P', activeViewId: null });
    assert.equal(editor.editing, false);
  });

  it('does not reopen an edit cancelled during navigation', () => {
    render({ projectKey: 'P', activeViewId: view.id });
    act(() => editor.beginEditView(anyView));
    act(() => editor.cancelEdits());
    render({ projectKey: 'P', activeViewId: anyView.id });
    assert.equal(editor.editing, false);
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
  });

  it('submits a new view once and leaves a later selection alone', async () => {
    const response = Promise.withResolvers<Response>();
    let requests = 0;
    globalThis.fetch = (async () => {
      requests++;
      return response.promise.then((result) => result.clone());
    }) as typeof fetch;
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.beginNewView());
    act(() => editor.setDraftName('New view'));
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = Promise.all([editor.saveEdits(), editor.saveEdits()]);
    });
    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.changeFilters({ conditions: [mine] }));
    await act(async () => {
      response.resolve(Response.json({ ...view, id: 10 }));
      await pending;
    });
    assert.equal(requests, 1);
    assert.deepEqual(selections, []);
    assert.deepEqual(editor.filters, { conditions: [mine] });
  });

  it('clears filters folded into a save after leaving for a different draft', async () => {
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (async () => response.promise) as typeof fetch;
    render({ projectKey: 'P', activeViewId: view.id });
    act(() => editor.changeFilters({ conditions: [urgent] }));
    act(() => editor.beginEditView(view));
    act(() => editor.changeFilters({ conditions: [bugs] }));
    let pending!: Promise<void>;
    await act(async () => {
      pending = editor.saveEdits();
    });

    render({ projectKey: 'P', activeViewId: anyView.id });
    act(() => editor.changeFilters({ conditions: [mine] }));
    act(() => editor.beginEditView(anyView));
    await act(async () => {
      response.resolve(Response.json(view));
      await pending;
    });

    assert.equal(editor.editing, true);
    assert.deepEqual(stored(), { P: { [anyView.id]: { conditions: [mine] } } });
    render({ projectKey: 'P', activeViewId: view.id });
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
  });

  for (const changed of [false, true]) {
    it(`reopens a tab before Save completes with ${changed ? 'new' : 'no'} ad-hoc filters`, async () => {
      const response = Promise.withResolvers<Response>();
      globalThis.fetch = (async () => response.promise) as typeof fetch;
      render({ projectKey: 'P', activeViewId: view.id });
      act(() => editor.changeFilters({ conditions: [urgent] }));
      act(() => editor.beginEditView(view));
      let pending!: Promise<void>;
      await act(async () => {
        pending = editor.saveEdits();
      });
      render({ projectKey: 'P', activeViewId: null });
      render({ projectKey: 'P', activeViewId: view.id });
      if (changed) act(() => editor.changeFilters({ conditions: [mine] }));
      await act(async () => {
        response.resolve(Response.json(view));
        await pending;
      });
      assert.deepEqual(editor.filters, changed ? { conditions: [mine] } : EMPTY_FILTER_SET);
      assert.deepEqual(stored().P[view.id], changed ? { conditions: [mine] } : undefined);
    });
  }

  it('clears folded filters even when a deleted field drops out during the edit', async () => {
    globalThis.fetch = (async () => Response.json(view)) as typeof fetch;
    render({ projectKey: 'P', activeViewId: view.id });
    act(() => editor.changeFilters({ conditions: [urgent, onDeletedField] }));
    act(() => editor.beginEditView(view));
    render({ projectKey: 'P', activeViewId: view.id, fields: [] });
    await act(() => editor.saveEdits());
    assert.deepEqual(editor.filters, EMPTY_FILTER_SET);
    assert.deepEqual(stored(), { P: {} });
  });

  it('restores All when Back visits a deleted view during a draft', () => {
    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeFilters({ conditions: [mine] }));
    act(() => editor.changeView('calendar'));
    act(() => editor.beginDuplicate(view, 'Copy'));
    assert.equal(editor.view, 'table');
    render({ projectKey: 'P', activeViewId: 999 });
    render({ projectKey: 'P', activeViewId: null });
    assert.equal(editor.editing, false);
    assert.deepEqual(editor.filters, { conditions: [mine] });
    assert.equal(editor.view, 'calendar');
  });

  it('does not close a different draft or erase its filters when the old save finishes', async () => {
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (async () => response.promise) as typeof fetch;
    render({ projectKey: 'P', activeViewId: 8 });
    act(() => editor.changeFilters({ conditions: [mine] }));
    act(() => editor.beginEditView(anyView));
    let pending!: Promise<void>;
    await act(async () => {
      pending = editor.saveEdits();
    });
    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.beginEditView(view));
    act(() => editor.changeFilters({ conditions: [urgent] }));
    await act(async () => {
      response.resolve(Response.json(anyView));
      await pending;
    });
    assert.equal(editor.editing, true);
    assert.deepEqual(editor.filters, { conditions: [urgent] });
    assert.deepEqual(stored().P['8'], { conditions: [mine] });
  });

  for (const destination of ['another tab', 'project settings', 'another project']) {
    it(`does not redirect a pending create from ${destination}`, async () => {
      const response = Promise.withResolvers<Response>();
      globalThis.fetch = (async () => response.promise) as typeof fetch;
      for (const key of ['P', 'Q']) client.setQueryData(qk.views(key), []);
      render({ projectKey: 'P', activeViewId: null });
      act(() => editor.changeFilters({ conditions: [mine] }));
      act(() => editor.changeView('calendar'));
      act(() => editor.beginNewView());
      act(() => editor.changeFilters({ conditions: [urgent] }));
      act(() => editor.changeView('timeline'));
      act(() => editor.setDraftName('New view'));
      let pending!: Promise<void>;
      await act(async () => {
        pending = editor.saveEdits();
      });
      if (destination === 'another tab') act(() => editor.selectView(7));
      if (destination === 'project settings') window.history.pushState({}, '', '/P/settings');
      if (destination === 'another project') render({ projectKey: 'Q', activeViewId: null });
      await act(async () => {
        response.resolve(Response.json({ ...view, id: 10 }));
        await pending;
      });
      assert.deepEqual(selections, destination === 'another tab' ? [7] : []);
      if (destination === 'project settings') {
        assert.equal(editor.editing, false);
        assert.deepEqual(editor.filters, { conditions: [mine] });
        assert.equal(editor.view, 'calendar');
      }
      assert.equal(client.getQueryState(qk.views('P'))?.isInvalidated, true);
      assert.equal(client.getQueryState(qk.views('Q'))?.isInvalidated, false);
    });
  }

  it('does not leave the next tab when hiding the old one finishes', async () => {
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (async () => response.promise) as typeof fetch;
    render({ projectKey: 'P', activeViewId: 7 });
    let pending!: Promise<void>;
    await act(async () => {
      pending = editor.hideView(view);
    });
    render({ projectKey: 'P', activeViewId: 8 });
    await act(async () => {
      response.resolve(new Response(null, { status: 204 }));
      await pending;
    });
    assert.deepEqual(selections, []);
  });

  it('keeps a reopened edit on the same view when an older request completes', async () => {
    const response = Promise.withResolvers<Response>();
    globalThis.fetch = (async () => response.promise) as typeof fetch;
    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.beginEditView(view));
    let pending!: Promise<void>;
    await act(async () => {
      pending = editor.saveEdits();
    });
    act(() => editor.cancelEdits());
    act(() => editor.beginEditView(view));
    act(() => editor.setDraftName('New name'));
    await act(async () => {
      response.resolve(Response.json(view));
      await pending;
    });
    assert.equal(editor.editing, true);
    assert.equal(editor.draftName, 'New name');
  });

  it('lets the editor retry the same draft after a failed save', async () => {
    render({ projectKey: 'P', activeViewId: 7 });
    act(() => editor.beginEditView(view));
    act(() => editor.setDraftName('Retry me'));
    globalThis.fetch = (async () => new Response(null, { status: 503 })) as typeof fetch;
    await act(async () => {
      await assert.rejects(editor.saveEdits());
    });
    assert.equal(editor.saving, false);
    assert.equal(editor.editing, true);
    assert.equal(editor.draftName, 'Retry me');
    globalThis.fetch = (async () => Response.json(view)) as typeof fetch;
    await act(() => editor.saveEdits());
    assert.equal(editor.editing, false);
    assert.equal(editor.saving, false);
  });

  it('persists statusOrder per project on the All tab and only on Save for a saved view', async () => {
    const patches: unknown[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const patch = JSON.parse(String(init?.body));
      patches.push(patch);
      return Response.json({ ...view, ...patch });
    }) as typeof fetch;

    render({ projectKey: 'P', activeViewId: null });
    act(() => editor.changeSettings({ ...editor.settings, statusOrder: [3, 1, 2] }));

    remount({ projectKey: 'P', activeViewId: null });
    assert.deepEqual(editor.settings.statusOrder, [3, 1, 2]);

    render({ projectKey: 'Q', activeViewId: null });
    assert.deepEqual(editor.settings.statusOrder, []);

    render({ projectKey: 'P', activeViewId: 7 });
    assert.deepEqual(editor.settings.statusOrder, []);
    act(() => editor.changeSettings({ ...editor.settings, statusOrder: [2, 1] }));
    remount({ projectKey: 'P', activeViewId: 7 });
    assert.deepEqual(editor.settings.statusOrder, []);

    act(() => editor.beginEditView(view));
    act(() => editor.changeSettings({ ...editor.settings, statusOrder: [2, 1] }));
    act(() => editor.cancelEdits());
    assert.deepEqual(editor.settings.statusOrder, []);

    act(() => editor.beginEditView(view));
    act(() => editor.changeSettings({ ...editor.settings, statusOrder: [2, 1] }));
    await act(() => editor.saveEdits());
    assert.deepEqual(
      (patches[0] as { display: { statusOrder: number[] } }).display.statusOrder,
      [2, 1],
    );
  });
});
