import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import { usePaging } from '@/hooks/usePaging';
import { EMPTY_HOME_SCOPE } from '@/utils/homeScope';
import teams from '../../../../messages/en/teams.json';
import { useAgentHomeFilters } from './useAgentHomeFilters';

const replaced = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;
const PROVIDERS = [{ key: 'openai', label: 'OpenAI' }];
const TEAM = { kind: 'teamIds', id: 4, label: 'Platform' };

let originals: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let seen: { filters: ReturnType<typeof useAgentHomeFilters>; page: number };
let jumped: boolean;
let cleared: number;

function scopeOf(picked: number[]): HomeScopeState {
  return {
    loaded: true,
    scope: { ...EMPTY_HOME_SCOPE, teamIds: picked },
    options: { workspaceIds: [], teamIds: [TEAM], projectIds: [] },
    projectIds: [1],
    toggle: () => {},
    only: () => {},
    clear: () => (cleared += 1),
  } as unknown as HomeScopeState;
}

async function render(scope: HomeScopeState) {
  function Probe() {
    const paging = usePaging();
    seen = { filters: useAgentHomeFilters(PROVIDERS, paging, scope), page: paging.params.page };
    // A later page at first, so a filter's change shows it goes back to the first.
    if (!jumped) {
      jumped = true;
      paging.setPage(3);
    }
    return null;
  }
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ teams }} timeZone="UTC">
        <Probe />
      </NextIntlClientProvider>,
    ),
  );
}

const section = (key: string) => seen.filters.sections.find((one) => one.key === key);

beforeEach(() => {
  originals = new Map(
    replaced.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  root = createRoot(document.getElementById('root')!);
  jumped = false;
  cleared = 0;
});

afterEach(async () => {
  await act(async () => root.unmount());
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

describe('useAgentHomeFilters', () => {
  it('offers the kinds, the triggers, the providers given and the new-projects switch', async () => {
    await render(scopeOf([]));
    assert.deepEqual(
      section('kind')?.options.map((one) => one.value),
      ['internal', 'external'],
    );
    assert.deepEqual(
      section('trigger')?.options.map((one) => one.value),
      ['mention', 'delegation', 'field'],
    );
    assert.deepEqual(section('provider')?.options, [{ value: 'openai', label: 'OpenAI' }]);
    assert.deepEqual(
      section('newProjects')?.options.map((one) => one.value),
      ['on', 'off'],
    );
    assert.equal(seen.filters.filtered, false);
    assert.equal(seen.page, 3);
  });

  it('narrows the list by each filter and goes back to the first page', async () => {
    await render(scopeOf([]));
    await act(async () => seen.filters.onFilterChange('kind', ['internal']));
    await act(async () => seen.filters.onFilterChange('trigger', ['mention', 'field']));
    await act(async () => seen.filters.onFilterChange('provider', ['openai']));
    await act(async () => seen.filters.onFilterChange('newProjects', ['off']));
    assert.deepEqual(seen.filters.filter, {
      search: undefined,
      kinds: ['internal'],
      triggers: ['mention', 'field'],
      providers: ['openai'],
      newProjects: ['off'],
    });
    assert.equal(seen.filters.filtered, true);
    assert.equal(seen.page, 1);

    await act(async () => seen.filters.clear());
    assert.deepEqual(seen.filters.filter, {
      search: undefined,
      kinds: [],
      triggers: [],
      providers: [],
      newProjects: [],
    });
    assert.equal(seen.filters.filtered, false);
    assert.equal(cleared, 1);
  });

  it('adds the Home scope as a section whose chip clears it', async () => {
    await render(scopeOf([4]));
    assert.deepEqual(section('space')?.selected, ['teamIds:4']);
    assert.equal(seen.filters.filtered, true);
    await act(async () => seen.filters.onFilterChange('space', []));
    assert.equal(cleared, 1);
    assert.equal(seen.page, 1);
  });
});
