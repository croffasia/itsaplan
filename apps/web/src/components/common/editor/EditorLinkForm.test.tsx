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

const pageEditor = (content: string) =>
  new Editor({ element: document.createElement('div'), extensions: documentExtensions(), content });

async function openForm(editor: Editor) {
  const form = { closed: 0 };
  await act(() =>
    root.render(
      <NextIntlClientProvider locale="en" timeZone="UTC" messages={{ common }}>
        <EditorLinkForm editor={editor} onDone={() => form.closed++} />
      </NextIntlClientProvider>,
    ),
  );
  return form;
}

async function type(address: string) {
  const input = document.querySelector('input')!;
  await act(() => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      address,
    );
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
}

const submit = () => act(() => document.querySelector('form')!.requestSubmit());

async function apply(address: string) {
  await type(address);
  await submit();
}

const refusal = () => document.querySelector('[role="alert"]');

describe('EditorLinkForm', () => {
  it('stays open and says a refused address was refused', async () => {
    const editor = pageEditor('<p>Docs</p>');
    editor.commands.selectAll();
    const form = await openForm(editor);

    await apply('example.com');
    assert.equal(form.closed, 0);
    assert.equal(refusal()?.textContent, common.editor.linkRefused);
    assert.equal(editor.getAttributes('link').href, undefined);

    await type('https://example.com');
    assert.equal(refusal(), null);
    await submit();
    assert.equal(form.closed, 1);
    assert.equal(editor.getAttributes('link').href, 'https://example.com');
    editor.destroy();
  });

  it('stays open on an image link address that is refused', async () => {
    const editor = pageEditor('<img src="https://example.com/a.png">');
    editor.commands.setNodeSelection(0);
    const form = await openForm(editor);

    await apply('example.com');
    assert.equal(form.closed, 0);
    assert.equal(refusal()?.textContent, common.editor.linkRefused);
    assert.equal(editor.state.doc.firstChild?.attrs.href, null);

    await apply('https://example.com');
    assert.equal(form.closed, 1);
    assert.equal(editor.state.doc.firstChild?.attrs.href, 'https://example.com');
    editor.destroy();
  });

  it('closes with no message over code, which takes no link', async () => {
    const editor = pageEditor('<pre><code>Docs</code></pre>');
    editor.commands.selectAll();
    const form = await openForm(editor);

    await apply('https://example.com');
    assert.equal(form.closed, 1);
    assert.equal(refusal(), null);
    assert.equal(editor.getAttributes('link').href, undefined);
    editor.destroy();
  });
});
