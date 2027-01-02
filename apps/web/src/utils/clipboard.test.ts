import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { JSDOM } from 'jsdom';
import { copyText } from './clipboard';

let dom: JSDOM;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  dom = new JSDOM('<input id="menu" value="selected in the menu" />');
  const globals = { window: dom.window, navigator: {} };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
});

afterEach(() => {
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  dom.window.close();
});

// The copy command of a browser: the focused element gets a copy event, and what is selected
// there is copied unless a listener gave the event other text.
function copyCommand() {
  let clipboard = '';
  dom.window.document.execCommand = () => {
    const menu = dom.window.document.querySelector<HTMLInputElement>('#menu')!;
    const event = new dom.window.Event('copy', { bubbles: true, cancelable: true });
    Object.assign(event, {
      clipboardData: { setData: (_type: string, value: string) => (clipboard = value) },
    });
    if (menu.dispatchEvent(event)) clipboard = menu.value;
    return true;
  };
  return () => clipboard;
}

describe('copyText without the clipboard API', () => {
  it('copies the text when an open menu holds the focus', async () => {
    const clipboard = copyCommand();
    assert.equal(await copyText('https://plan.example.com/IAP-42'), true);
    assert.equal(clipboard(), 'https://plan.example.com/IAP-42');
  });

  it('leaves the next copy of the user alone', async () => {
    const clipboard = copyCommand();
    await copyText('https://plan.example.com/IAP-42');
    dom.window.document.execCommand('copy');
    assert.equal(clipboard(), 'selected in the menu');
    assert.equal(dom.window.document.querySelector('textarea'), null);
  });

  it('does not tell an open popover that the focus left it', async () => {
    let left = false;
    dom.window.document.addEventListener('focusin', () => (left = true));
    // In a browser select() also focuses the textarea; in jsdom it does not.
    dom.window.document.execCommand = () => {
      dom.window.document.querySelector('textarea')!.focus();
      return true;
    };
    await copyText('https://plan.example.com/IAP-42');
    assert.equal(left, false);
  });

  it('says no when the command ran without a copy event', async () => {
    dom.window.document.execCommand = () => true;
    assert.equal(await copyText('https://plan.example.com/IAP-42'), false);
  });
});
