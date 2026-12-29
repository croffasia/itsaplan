import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { useIssuePanelSteps } from './useIssuePanelSteps';

const replacedGlobals = [
  'window',
  'document',
  'KeyboardEvent',
  'HTMLElement',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;
let opened: number[];

async function render(order: number[], openIssueId: number | null) {
  function Probe() {
    useIssuePanelSteps({ current: order }, openIssueId, (id) => opened.push(id));
    return <input aria-label="Title" />;
  }
  await act(async () => root.render(<Probe />));
}

const press = (key: string, target: EventTarget = window) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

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
  opened = [];
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('useIssuePanelSteps', () => {
  it('opens the next and the previous issue in the layout order, each once', async () => {
    await render([4, 2, 9, 2], 2);
    await press('j');
    await press('k');
    assert.deepEqual(opened, [9, 4]);
  });

  it('stops at the ends and leaves an issue off the layout alone', async () => {
    await render([4, 2], 4);
    await press('k');
    await render([4, 2], 7);
    await press('j');
    assert.deepEqual(opened, []);
  });

  it('steps in the dialog that shows the issue and not under another one', async () => {
    await render([4, 2, 9], 4);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.dataset.state = 'open';
    document.body.append(dialog);
    await press('j');
    assert.deepEqual(opened, []);
    dialog.innerHTML = '<div data-issue-detail></div>';
    await press('j');
    assert.deepEqual(opened, [2]);
  });

  it('leaves the keys to a text field and does nothing with the panel closed', async () => {
    await render([4, 2], 4);
    await press('j', document.querySelector('input')!);
    await render([4, 2], null);
    await press('j');
    assert.deepEqual(opened, []);
  });
});
