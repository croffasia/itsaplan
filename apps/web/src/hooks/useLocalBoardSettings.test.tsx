import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { EMPTY_FILTER_SET, type FilterCondition } from '@/utils/filters';
import { projectFeatures, type ProjectFeatureSet } from '@/utils/projectFeatures';
import { normalizeSavedDisplay } from '@/utils/viewSettings';
import { useLocalBoardSettings } from './useLocalBoardSettings';

const STORE_KEY = 'test_board_settings';
const replacedGlobals = ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;
let board: ReturnType<typeof useLocalBoardSettings>;

const mine: FilterCondition = { id: 'a', field: 'assignee', op: 'is', values: ['user-1'] };
const onField: FilterCondition = { id: 'b', field: 'cf:7', op: 'is', values: [1] };
const onDeletedField: FilterCondition = { id: 'c', field: 'cf:42', op: 'is', values: [2] };

const allOn = Object.fromEntries(
  Object.keys(projectFeatures(null)).map((section) => [section, true]),
) as unknown as ProjectFeatureSet;

function BoardProbe({
  id = 1,
  fields = null,
  features = allOn,
}: {
  id?: number;
  fields?: { id: number }[] | null;
  features?: ProjectFeatureSet;
}) {
  board = useLocalBoardSettings(STORE_KEY, id, features, fields);
  return null;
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

  const { createRoot } = await import('react-dom/client');
  const rootElement = document.querySelector('#root');
  assert.ok(rootElement);
  root = createRoot(rootElement);
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useLocalBoardSettings', () => {
  it('keeps the display of each layout apart, starting from an entry stored flat', () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ 1: { layout: 'table', properties: ['priority'] } }),
    );
    act(() => root.render(<BoardProbe />));
    assert.equal(board.view, 'table');
    assert.deepEqual(board.settings.properties, ['priority']);

    act(() => board.changeView('timeline'));
    assert.deepEqual(board.settings.properties, []);
    act(() => board.changeSettings({ ...board.settings, properties: ['status'] }));

    act(() => board.changeView('table'));
    assert.deepEqual(board.settings.properties, ['priority']);
    act(() => board.changeView('timeline'));
    assert.deepEqual(board.settings.properties, ['status']);
  });

  it('keeps parent lanes per Kanban board across reloads and hidden subtasks', () => {
    act(() => root.render(<BoardProbe />));
    act(() => board.changeSettings({ ...board.settings, parentSwimlanes: true }));
    act(() => board.changeView('table'));
    assert.equal(board.settings.parentSwimlanes, false);
    act(() => board.changeView('kanban'));
    assert.equal(board.settings.parentSwimlanes, true);

    const features = { ...allOn, subtasks: false };
    act(() => root.render(<BoardProbe features={features} />));
    assert.equal(board.settings.parentSwimlanes, false);
    act(() => board.changeSettings({ ...board.settings, showLinks: true }));
    act(() => root.render(<BoardProbe key="again" />));
    assert.equal(board.settings.parentSwimlanes, true);
    assert.equal(board.settings.showLinks, true);
    act(() => root.render(<BoardProbe id={2} />));
    assert.equal(board.settings.parentSwimlanes, false);
  });

  it('keeps an explicit swimlane choice over a hidden section', () => {
    act(() => root.render(<BoardProbe />));
    act(() => board.changeSettings({ ...board.settings, subgroup: 'cycle' }));
    act(() => root.render(<BoardProbe features={{ ...allOn, cycles: false }} />));
    act(() => board.changeSettings({ ...board.settings, parentSwimlanes: true }));
    act(() => root.render(<BoardProbe key="cycles" />));
    assert.equal(board.settings.subgroup, 'none');
    assert.equal(board.settings.parentSwimlanes, true);

    act(() => root.render(<BoardProbe features={{ ...allOn, subtasks: false }} />));
    act(() => board.changeSettings({ ...board.settings, subgroup: 'priority' }));
    act(() => root.render(<BoardProbe key="subtasks" />));
    assert.equal(board.settings.subgroup, 'priority');
    assert.equal(board.settings.parentSwimlanes, false);
  });

  it('restores parent lanes only on a saved Kanban with status columns', () => {
    const display = { layout: 'kanban', group: 'status', parentSwimlanes: true };
    const saved = normalizeSavedDisplay({ ...display, subgroup: 'priority' });
    assert.equal(saved.parentSwimlanes, true);
    assert.equal(saved.subgroup, 'none');
    for (const patch of [
      { group: 'priority' },
      { parentSwimlanes: 'true' },
      { layout: 'table' },
      { layout: 'timeline' },
      { layout: 'calendar' },
    ]) {
      assert.equal(normalizeSavedDisplay({ ...display, ...patch }).parentSwimlanes, false);
    }
  });

  it('keeps the filters of each board, next to its display, across a remount', () => {
    act(() => root.render(<BoardProbe />));
    act(() => board.changeFilters({ conditions: [mine] }));
    act(() => board.changeView('table'));
    act(() => board.changeSettings({ ...board.settings, properties: ['priority'] }));

    act(() => root.render(<BoardProbe key="again" />));
    assert.deepEqual(board.filters, { conditions: [mine] });
    assert.equal(board.view, 'table');
    act(() => root.render(<BoardProbe id={2} />));
    assert.deepEqual(board.filters, EMPTY_FILTER_SET);
  });

  it('drops the stored filters once cleared, and ignores ones it cannot read', () => {
    act(() => root.render(<BoardProbe />));
    act(() => board.changeFilters({ conditions: [mine] }));
    act(() => board.changeFilters(EMPTY_FILTER_SET));
    assert.deepEqual(JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null'), { 1: {} });

    localStorage.setItem(STORE_KEY, JSON.stringify({ 1: { filters: { conditions: 'mine' } } }));
    act(() => root.render(<BoardProbe key="again" />));
    assert.deepEqual(board.filters, EMPTY_FILTER_SET);
  });

  it('drops a stored condition on a deleted custom field once the fields are known', () => {
    const stored = { conditions: [mine, onField, onDeletedField] };
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({ 1: { filters: stored }, 2: { filters: stored } }),
    );
    const fields = [{ id: 7 }];

    // Fields not loaded yet: nothing can be told apart, so nothing is dropped.
    act(() => root.render(<BoardProbe />));
    assert.deepEqual(board.filters, stored);
    act(() => root.render(<BoardProbe fields={fields} />));
    assert.deepEqual(board.filters, { conditions: [mine, onField] });

    // Fields already known when another board loads its stored set.
    act(() => root.render(<BoardProbe id={2} fields={fields} />));
    assert.deepEqual(board.filters, { conditions: [mine, onField] });

    // The next change stores the set without it.
    act(() => board.changeFilters({ conditions: [onField] }));
    assert.deepEqual(JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')[2].filters, {
      conditions: [onField],
    });
  });

  it('leaves out a section the project turned off and keeps it in the stored entry', () => {
    localStorage.setItem(
      STORE_KEY,
      JSON.stringify({
        1: {
          layout: 'table',
          views: {
            table: {
              group: 'cycle',
              properties: ['priority', 'estimateTime', 'status'],
              showSubtasks: true,
            },
          },
        },
      }),
    );
    const features = { ...allOn, cycles: false, timeEstimate: false, subtasks: false };
    act(() => root.render(<BoardProbe features={features} />));
    assert.equal(board.settings.group, 'status');
    assert.deepEqual(board.settings.properties, ['priority', 'status']);
    assert.equal(board.settings.showSubtasks, false);

    act(() => board.changeSettings({ ...board.settings, properties: ['priority'] }));
    assert.deepEqual(board.settings.properties, ['priority']);
    const stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')[1].views.table;
    assert.equal(stored.group, 'cycle');
    assert.deepEqual(stored.properties, ['priority', 'estimateTime']);
    assert.equal(stored.showSubtasks, true);

    act(() => root.render(<BoardProbe key="on" />));
    assert.equal(board.settings.group, 'cycle');
    assert.deepEqual(board.settings.properties, ['priority', 'estimateTime']);
  });
});
