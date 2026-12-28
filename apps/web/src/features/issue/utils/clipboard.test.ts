import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { copyIssueLinkWithTitle } from './clipboard';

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
