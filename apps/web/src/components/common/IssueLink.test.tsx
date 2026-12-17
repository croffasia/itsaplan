import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { IssuePanelOpenerCtx } from '@/context/issuePanelContext';

const replacedGlobals = [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'Event',
  'MouseEvent',
  'IS_REACT_ACT_ENVIRONMENT',
] as const;

let dom: JSDOM;
let root: Root;
let originalGlobalDescriptors: Map<string, PropertyDescriptor | undefined>;

async function renderLink(opened: number[]) {
  const { default: IssueLink } = await import('./IssueLink');
  await act(async () =>
    root.render(
      <IssuePanelOpenerCtx.Provider value={(id) => opened.push(id)}>
        <IssueLink issueId={7} href="/acme/eng/issue/7">
          ENG-7
        </IssueLink>
      </IssuePanelOpenerCtx.Provider>,
    ),
  );
  return document.querySelector('a')!;
}

// Dispatches a click and says whether the link was left to follow its address.
async function click(anchor: HTMLAnchorElement, init: MouseEventInit = {}) {
  const event = new dom.window.MouseEvent('click', { bubbles: true, cancelable: true, ...init });
  // Read before jsdom would navigate, then kept from navigating.
  let followed = false;
  document.addEventListener(
    'click',
    (e) => {
      followed = !e.defaultPrevented;
      e.preventDefault();
    },
    { once: true },
  );
  await act(async () => void anchor.dispatchEvent(event));
  return followed;
}

beforeEach(async () => {
  originalGlobalDescriptors = new Map(
    replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div id="root"></div>', { url: 'https://app.test/acme' });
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
  root = createRoot(document.querySelector('#root')!);
});

afterEach(async () => {
  await act(async () => root.unmount());
  dom.window.close();
  for (const [name, descriptor] of originalGlobalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

describe('IssueLink', () => {
  it('opens the issue in the side panel on a plain click there', async () => {
    const opened: number[] = [];
    const anchor = await renderLink(opened);
    assert.equal(anchor.getAttribute('href'), '/acme/eng/issue/7');

    assert.equal(await click(anchor), false);
    assert.deepEqual(opened, [7]);
  });

  it('leaves a click with Cmd, Ctrl or Shift to the link', async () => {
    const opened: number[] = [];
    const anchor = await renderLink(opened);

    assert.equal(await click(anchor, { metaKey: true }), true);
    assert.equal(await click(anchor, { ctrlKey: true }), true);
    assert.equal(await click(anchor, { shiftKey: true }), true);
    assert.deepEqual(opened, []);
  });
});
