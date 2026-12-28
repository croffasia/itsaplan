import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  DEFAULT_INITIATIVES_DISPLAY,
  isGroupCollapsed,
  readInitiativesDisplay,
  rememberInitiativesDisplay,
  toggleGroup,
} from './initiativesDisplay';

let store: Map<string, string>;
const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  store = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
});

afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'localStorage', original);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('initiatives display', () => {
  it('keeps the last display of each place apart', () => {
    rememberInitiativesDisplay('MKT', { ...DEFAULT_INITIATIVES_DISPLAY, grouping: 'owner' });
    assert.equal(readInitiativesDisplay('MKT').grouping, 'owner');
    assert.deepEqual(readInitiativesDisplay('workspace:1'), DEFAULT_INITIATIVES_DISPLAY);
  });

  it('falls back field by field on a value it does not know', () => {
    store.set(
      'initiatives-display:MKT',
      JSON.stringify({
        grouping: 'cycle',
        sort: { field: 'progress', dir: 'desc' },
        columns: ['labels', 'gone', 'owner'],
        scale: 'quarter',
      }),
    );
    assert.deepEqual(readInitiativesDisplay('MKT'), {
      ...DEFAULT_INITIATIVES_DISPLAY,
      sort: { field: 'createdAt', dir: 'desc' },
      columns: ['owner', 'labels'],
      scale: 'quarter',
    });
  });

  it('reads a project column, field and grouping stored before as the team', () => {
    store.set(
      'initiatives-display:MKT',
      JSON.stringify({
        grouping: 'project',
        columns: ['project', 'owner'],
        timelineFields: ['project'],
      }),
    );
    assert.deepEqual(readInitiativesDisplay('MKT'), {
      ...DEFAULT_INITIATIVES_DISPLAY,
      grouping: 'team',
      columns: ['team', 'owner'],
      timelineFields: ['team'],
    });
  });

  it('remembers the separate blocks and the folded groups of a place', () => {
    const folded = toggleGroup(DEFAULT_INITIATIVES_DISPLAY, 'planned');
    rememberInitiativesDisplay('MKT', {
      ...DEFAULT_INITIATIVES_DISPLAY,
      separate: true,
      collapsed: folded,
    });
    const display = readInitiativesDisplay('MKT');
    assert.equal(display.separate, true);
    assert.equal(isGroupCollapsed(display, 'planned'), true);
    assert.equal(isGroupCollapsed(display, 'active'), false);
    assert.equal(isGroupCollapsed(readInitiativesDisplay('OPS'), 'planned'), false);
    assert.deepEqual(toggleGroup(display, 'planned'), []);
  });

  it('keeps the folded groups of each grouping apart', () => {
    const byOwner = { ...DEFAULT_INITIATIVES_DISPLAY, grouping: 'owner' as const };
    const collapsed = toggleGroup(byOwner, 'none');
    assert.equal(isGroupCollapsed({ ...byOwner, collapsed }, 'none'), true);
    assert.equal(isGroupCollapsed({ ...byOwner, grouping: 'priority', collapsed }, 'none'), false);
  });

  it('keeps a label group folded when another label of its name joins it', () => {
    const byLabel = { ...DEFAULT_INITIATIVES_DISPLAY, grouping: 'label' as const };
    const display = { ...byLabel, collapsed: toggleGroup(byLabel, '5') };
    assert.equal(isGroupCollapsed(display, '5,9'), true);
    assert.equal(isGroupCollapsed(display, '15'), false);
    assert.deepEqual(toggleGroup(display, '5,9'), []);
  });

  it('reads the default from storage that holds no object', () => {
    store.set('initiatives-display:MKT', 'not json');
    assert.deepEqual(readInitiativesDisplay('MKT'), DEFAULT_INITIATIVES_DISPLAY);
  });
});
