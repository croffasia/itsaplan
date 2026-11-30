import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { usePersistedWidth } from './usePersistedWidth';

type Result = ReturnType<typeof usePersistedWidth>;

const KEY = 'docs-rail:width';

let dom: JSDOM;
let root: Root;
let result: Result | null;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

function Probe() {
  result = usePersistedWidth(KEY, 272, 272, 640);
  return null;
}

async function mount() {
  const { createRoot } = await import('react-dom/client');
  const element = document.querySelector('#root');
  assert.ok(element);
  root = createRoot(element);
  act(() => root.render(<Probe />));
  assert.ok(result);
  return result;
}

beforeEach(() => {
  originalGlobalDescriptors = new Map(
    ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT'].map((name) => [
      name,
      Object.getOwnPropertyDescriptor(globalThis, name),
    ]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'http://localhost' });
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    localStorage: { configurable: true, value: dom.window.localStorage },
    IS_REACT_ACT_ENVIRONMENT: { configurable: true, value: true },
  });
  result = null;
});

afterEach(() => {
  act(() => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('usePersistedWidth', () => {
  it('starts at the initial width when nothing is stored', async () => {
    assert.equal((await mount()).width, 272);
  });

  it('clamps a dragged width and stores it', async () => {
    const { setWidth } = await mount();
    act(() => setWidth(900.4));
    assert.equal(result?.width, 640);
    assert.equal(localStorage.getItem(KEY), '640');
    act(() => setWidth(100));
    assert.equal(result?.width, 272);
  });

  it('loads a stored width', async () => {
    localStorage.setItem(KEY, '400');
    await mount();
    assert.equal(result?.width, 400);
  });
});
