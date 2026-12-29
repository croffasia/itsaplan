import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Editor, Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Suggestion from '@tiptap/suggestion';
import { JSDOM } from 'jsdom';
import { leaveField } from './leaveField';

let dom: JSDOM;
let originals: Map<string, PropertyDescriptor | undefined>;

beforeEach(() => {
  dom = new JSDOM('<!doctype html><div></div><input />', {
    url: 'https://planner.test',
    pretendToBeVisual: true,
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    Node: dom.window.Node,
    Element: dom.window.Element,
    HTMLElement: dom.window.HTMLElement,
  };
  originals = new Map(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
});

afterEach(() => {
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

// An Escape a dialog has already handled.
function handledEscape() {
  const event = new dom.window.KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
  event.preventDefault();
  return event;
}

describe('leaveField', () => {
  it('closes an open list first, then runs the Escape of the editor', async () => {
    const calls: string[] = [];
    const editor = new Editor({
      element: document.querySelector('div')!,
      extensions: [
        StarterKit,
        Extension.create({
          name: 'list',
          addProseMirrorPlugins() {
            return [
              Suggestion({
                editor: this.editor,
                char: '@',
                render: () => ({ onExit: () => calls.push('list closed') }),
              }),
            ];
          },
        }),
        Extension.create({
          name: 'escape',
          priority: 50,
          addKeyboardShortcuts: () => ({ Escape: () => calls.push('editor left') > 0 }),
        }),
      ],
    });
    editor.commands.insertContent('ping @');
    // The plugin starts and ends its list asynchronously.
    await new Promise((resolve) => setTimeout(resolve));

    leaveField(editor.view.dom, handledEscape());
    await new Promise((resolve) => setTimeout(resolve));
    assert.deepEqual(calls, ['list closed']);

    leaveField(editor.view.dom, handledEscape());
    assert.deepEqual(calls, ['list closed', 'editor left']);
    editor.destroy();
  });

  it('takes the focus out of a plain field', () => {
    const input = document.querySelector('input')!;
    input.focus();
    leaveField(input, handledEscape());
    assert.equal(document.activeElement, document.body);
  });
});
