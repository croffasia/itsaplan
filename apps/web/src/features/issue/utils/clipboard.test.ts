import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { toast } from 'sonner';
import { copyAndTell, copyIssueLinkWithTitle } from './clipboard';

const spyOn = createRequire(import.meta.url)('bun:test').spyOn as (
  target: object,
  method: string,
) => { mock: { calls: unknown[][] }; mockRestore(): void };

test('copies a titled issue link as HTML and Markdown, with a plain text fallback', async () => {
  const dom = new JSDOM();
  const original = ['document', 'navigator', 'ClipboardItem'].map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  const url = 'https://plan.example.com/IAP-42';
  let formats: Record<string, Blob> = {};
  let plain = '';
  class Item {
    constructor(data: Record<string, Blob>) {
      formats = data;
    }
  }
  const clipboard = {
    write: async () => {},
    writeText: async (value: string) => {
      plain = value;
    },
  };
  try {
    Object.defineProperties(globalThis, {
      document: { configurable: true, value: dom.window.document },
      navigator: { configurable: true, value: { clipboard } },
      ClipboardItem: { configurable: true, value: Item },
    });
    assert.ok(await copyIssueLinkWithTitle(url, 'IAP-42 [Fix] <img>'));
    assert.equal(
      await formats['text/html'].text(),
      `<a href="${url}">IAP-42 [Fix] &lt;img&gt;</a>`,
    );
    assert.equal(await formats['text/plain'].text(), String.raw`[IAP-42 \[Fix\] \<img\>](${url})`);
    clipboard.write = async () => {
      throw new Error('Unsupported clipboard format');
    };
    assert.ok(await copyIssueLinkWithTitle(url, 'IAP-42 Fix login'));
    assert.equal(plain, `[IAP-42 Fix login](${url})`);
  } finally {
    for (const { key, descriptor } of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});

// A page served over plain http has no clipboard API. `command` stands for the browser's
// answer to the copy command.
async function copyOverHttp(command: (dom: JSDOM) => boolean) {
  const dom = new JSDOM();
  const original = ['window', 'navigator'].map((key) => ({
    key,
    descriptor: Object.getOwnPropertyDescriptor(globalThis, key),
  }));
  const error = spyOn(toast, 'error');
  const success = spyOn(toast, 'success');
  dom.window.document.execCommand = () => command(dom);
  try {
    Object.defineProperties(globalThis, {
      window: { configurable: true, value: dom.window },
      navigator: { configurable: true, value: {} },
    });
    await copyAndTell(Promise.resolve('fix/iap-42'), 'Branch name copied', 'Could not copy');
    return { error: error.mock.calls, success: success.mock.calls };
  } finally {
    error.mockRestore();
    success.mockRestore();
    for (const { key, descriptor } of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
}

test('copies over plain http with the copy command', async () => {
  let copied = '';
  const told = await copyOverHttp(({ window }) => {
    const event = new window.Event('copy', { bubbles: true, cancelable: true });
    Object.assign(event, {
      clipboardData: { setData: (_type: string, value: string) => (copied = value) },
    });
    return !window.document.body.dispatchEvent(event);
  });
  assert.equal(copied, 'fix/iap-42');
  assert.deepEqual(told, { error: [], success: [['Branch name copied']] });
});

test('says the copy failed when the browser refuses the copy command too', async () => {
  const told = await copyOverHttp(() => false);
  assert.deepEqual(told, { error: [['Could not copy']], success: [] });
});
