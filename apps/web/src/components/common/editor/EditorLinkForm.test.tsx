import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Editor } from '@tiptap/core';
import { documentExtensions } from '@repo/editor';
import { act } from 'react';
import type { Root } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import { JSDOM } from 'jsdom';
import common from '../../../../messages/en/common.json';
import EditorLinkForm from './EditorLinkForm';

let dom: JSDOM;
let root: Root;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(async () => {
  dom = new JSDOM('<!doctype html><div id="form"></div>', {
    url: 'https://planner.test',
    pretendToBeVisual: true,
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    DOMParser: dom.window.DOMParser,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
    requestAnimationFrame: dom.window.requestAnimationFrame.bind(dom.window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  // Loaded once the globals exist: react-dom reads them to pick how it hears typing.
  const { createRoot } = await import('react-dom/client');
  root = createRoot(document.getElementById('form')!);
});

afterEach(async () => {
  await act(() => root.unmount());
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('EditorLinkForm', () => {
  it('stays open and says a refused address was refused', async () => {
    const editor = new Editor({
      element: document.createElement('div'),
      extensions: documentExtensions(),
      content: '<p>Docs</p>',
    });
    editor.commands.selectAll();
    let closed = 0;
    await act(() =>
      root.render(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
          <EditorLinkForm editor={editor} onDone={() => closed++} />
        </NextIntlClientProvider>,
      ),
    );
    const apply = async (address: string) => {
      const input = document.querySelector('input')!;
      await act(() => {
        Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
          input,
          address,
        );
        input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
      await act(() => document.querySelector('form')!.requestSubmit());
    };

    await apply('example.com');
    assert.equal(closed, 0);
    assert.equal(document.querySelector('[role="alert"]')?.textContent, common.editor.linkRefused);
    assert.equal(editor.getAttributes('link').href, undefined);

    await apply('https://example.com');
    assert.equal(closed, 1);
    assert.equal(editor.getAttributes('link').href, 'https://example.com');
    editor.destroy();
  });
});
