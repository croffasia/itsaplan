import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act, useState } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useExitOnEscape } from './useExitOnEscape';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'HTMLElement',
  'KeyboardEvent',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let exits: number;

function Surface({ closesField = false }: { closesField?: boolean }) {
  const [editing, setEditing] = useState(true);
  useExitOnEscape(() => exits++);
  return editing ? <input onKeyDown={() => closesField && setEditing(false)} /> : null;
}

function escape(target: EventTarget) {
  target.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

beforeEach(async () => {
  exits = 0;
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

describe('useExitOnEscape', () => {
  it('leaves a text field first and the surface on the next Escape', async () => {
    await act(async () => root.render(<Surface />));
    const input = document.querySelector('input')!;
    input.focus();
    await act(async () => escape(input));
    assert.equal(exits, 0);
    assert.notEqual(document.activeElement, input);

    await act(async () => escape(document.body));
    assert.equal(exits, 1);
  });

  it('stays when the same Escape closed the field', async () => {
    await act(async () => root.render(<Surface closesField />));
    await act(async () => escape(document.querySelector('input')!));
    assert.equal(document.querySelector('input'), null);
    assert.equal(exits, 0);
  });
});
