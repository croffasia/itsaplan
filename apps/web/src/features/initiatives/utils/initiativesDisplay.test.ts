import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  DEFAULT_INITIATIVES_DISPLAY,
  readInitiativesDisplay,
  rememberInitiativesDisplay,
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

  it('reads the default from storage that holds no object', () => {
    store.set('initiatives-display:MKT', 'not json');
    assert.deepEqual(readInitiativesDisplay('MKT'), DEFAULT_INITIATIVES_DISPLAY);
  });
});
