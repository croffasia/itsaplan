import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useRecentProjects } from './useRecentProjects';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'Event',
  'StorageEvent',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;
const KEY = 'project-switcher:user-1:recent';

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
const lists: Record<string, ReturnType<typeof useRecentProjects>> = {};

function Probe({ name }: { name: string }) {
  lists[name] = useRecentProjects('user-1');
  return null;
}

async function mount(...names: string[]) {
  await act(async () =>
    root.render(
      <>
        {names.map((name) => (
          <Probe key={name} name={name} />
        ))}
      </>,
    ),
  );
}

// What another tab of the same browser does: it writes the list and the browser tells the
// other tabs.
function writeFromAnotherTab(ids: number[]) {
  localStorage.setItem(KEY, JSON.stringify(ids));
  window.dispatchEvent(new StorageEvent('storage', { key: KEY }));
}

beforeEach(async () => {
  originals = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://example.test/' });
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
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useRecentProjects', () => {
  it('keeps the projects another tab opened when this one opens a project', async () => {
    await mount('tab');
    localStorage.setItem(KEY, JSON.stringify([2]));
    await act(async () => lists.tab!.record(1));
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)!), [1, 2]);
    assert.deepEqual(lists.tab!.ids, [1, 2]);
  });

  it('shows what another tab opened', async () => {
    await mount('tab');
    await act(async () => writeFromAnotherTab([5, 4]));
    assert.deepEqual(lists.tab!.ids, [5, 4]);
  });

  it('shows the project the recorder of this tab just put first', async () => {
    await mount('recorder', 'list');
    await act(async () => lists.recorder!.record(3));
    assert.deepEqual(lists.list!.ids, [3]);
  });

  it('replaces a stored value that is not JSON when this tab opens a project', async () => {
    localStorage.setItem(KEY, '{');
    await mount('tab');
    await act(async () => lists.tab!.record(1));
    assert.deepEqual(JSON.parse(localStorage.getItem(KEY)!), [1]);
  });
});
