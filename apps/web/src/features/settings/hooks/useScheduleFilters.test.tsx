import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import type { HomeScopeState } from '@/hooks/useHomeScope';
import { usePaging } from '@/hooks/usePaging';
import { EMPTY_HOME_SCOPE } from '@/utils/homeScope';
import settings from '../../../../messages/en/settings.json';
import { useScheduleFilters, type ScheduleFacets } from './useScheduleFilters';

const replaced = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'] as const;
const WRITER = { id: 7, name: 'writer', image: null };
const FACETS: ScheduleFacets = { types: ['cron', 'status'], agents: [WRITER] };

let originals: Map<string, PropertyDescriptor | undefined>;
let root: Root;
let seen: { filters: ReturnType<typeof useScheduleFilters>; page: number };
let jumped: boolean;

async function render(scope?: HomeScopeState) {
  function Probe() {
    const paging = usePaging();
    seen = { filters: useScheduleFilters(FACETS, paging, scope), page: paging.params.page };
    // A later page at first, so a filter's change shows it goes back to the first.
    if (!jumped) {
      jumped = true;
      paging.setPage(3);
    }
    return null;
  }
  await act(async () =>
    root.render(
      <NextIntlClientProvider locale="en" messages={{ settings }} timeZone="UTC">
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
});

afterEach(async () => {
  await act(async () => root.unmount());
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
});

describe('useScheduleFilters', () => {
  it('offers the types and agents the schedules have, and both statuses', async () => {
    await render();
    assert.deepEqual(
      section('type')?.options.map((one) => one.label),
      ['On a schedule', 'When an issue enters a state'],
    );
    assert.deepEqual(section('agent')?.options, [{ value: '7', label: 'writer', avatar: WRITER }]);
    assert.deepEqual(
      section('status')?.options.map((one) => one.value),
      ['active', 'paused'],
    );
    assert.equal(section('space'), undefined);
    assert.equal(seen.page, 3);
  });

  it('narrows the list by each filter and goes back to the first page', async () => {
    await render();
    await act(async () => seen.filters.onFilterChange('type', ['status']));
    await act(async () => seen.filters.onFilterChange('agent', ['7']));
    await act(async () => seen.filters.onFilterChange('status', ['paused']));
    assert.deepEqual(seen.filters.filter, {
      search: undefined,
      types: ['status'],
      agentIds: [7],
      statuses: ['paused'],
    });
    assert.equal(seen.filters.filtered, true);
    assert.equal(seen.page, 1);

    await act(async () => seen.filters.clear());
    assert.deepEqual(seen.filters.filter, {
      search: undefined,
      types: [],
      agentIds: [],
      statuses: [],
    });
    assert.equal(seen.filters.filtered, false);
  });

  it('adds the Home scope as a section whose chip clears it', async () => {
    let cleared = 0;
    const team = { kind: 'teamIds', id: 4, label: 'Platform' };
    const scope = {
      loaded: true,
      scope: { ...EMPTY_HOME_SCOPE, teamIds: [4] },
      options: { workspaceIds: [], teamIds: [team], projectIds: [] },
      projectIds: [1],
      toggle: () => {},
      only: () => {},
      clear: () => (cleared += 1),
    } as unknown as HomeScopeState;
    await render(scope);
    assert.equal(section('space')?.label, 'Project');
    assert.deepEqual(section('space')?.selected, ['teamIds:4']);
    assert.equal(seen.filters.filtered, true);
    await act(async () => seen.filters.onFilterChange('space', []));
    assert.equal(cleared, 1);
    assert.equal(seen.page, 1);
  });
});
