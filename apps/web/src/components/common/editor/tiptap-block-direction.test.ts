import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { Editor, type AnyExtension } from '@tiptap/core';
import { JSDOM } from 'jsdom';
import { documentEditorExtensions } from '@/features/documents/components/DocumentMarkdownEditor';
import { stickerEditorExtensions } from '@/features/notes/utils/stickerEditorExtensions';

const markdown = [
  '- English item',
  '- بند عربي',
  '  - nested English item',
  '',
  '1. ordered item',
  '',
  '- [ ] مهمة',
  '- [x] done task',
  '',
  '> اقتباس',
].join('\n');

const editors: [string, () => AnyExtension[]][] = [
  ['a note', () => stickerEditorExtensions('')],
  [
    'a Docs page',
    () => documentEditorExtensions({ placeholder: '', codeBlockLabel: '', tableLabel: '' }),
  ],
];

let dom: JSDOM;
let previous: Map<string, PropertyDescriptor | undefined>;
const created: Editor[] = [];

beforeEach(() => {
  const names = [
    'window',
    'document',
    'navigator',
    'Node',
    'getComputedStyle',
    'requestAnimationFrame',
  ];
  previous = new Map(
    names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
  );
  dom = new JSDOM('<!doctype html><div></div><div></div>');
  Object.defineProperties(globalThis, {
    window: { configurable: true, value: dom.window },
    document: { configurable: true, value: dom.window.document },
    navigator: { configurable: true, value: dom.window.navigator },
    Node: { configurable: true, value: dom.window.Node },
    getComputedStyle: { configurable: true, value: dom.window.getComputedStyle.bind(dom.window) },
    requestAnimationFrame: {
      configurable: true,
      value: (callback: FrameRequestCallback) => setTimeout(callback, 0),
    },
  });
});

afterEach(() => {
  for (const editor of created.splice(0)) editor.destroy();
  dom.window.close();
  for (const [name, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

function editor(extensions: AnyExtension[], index: number, content = markdown) {
  const mounted = new Editor({
    element: document.querySelectorAll('div')[index] as HTMLElement,
    extensions,
    content,
  });
  created.push(mounted);
  return mounted;
}

describe('text direction of list items and quotes', () => {
  for (const [name, extensions] of editors) {
    it(`gives each list item and quote in ${name} a dir of its own`, () => {
      const view = editor(extensions(), 0).view.dom;
      const blocks = [...view.querySelectorAll('li, blockquote')];

      assert.deepEqual(
        blocks.map((block) => [block.querySelector('p')?.textContent, block.getAttribute('dir')]),
        [
          ['English item', 'auto'],
          ['بند عربي', 'auto'],
          ['nested English item', 'auto'],
          ['ordered item', 'auto'],
          ['مهمة', 'auto'],
          ['done task', 'auto'],
          ['اقتباس', 'auto'],
        ],
      );
    });

    it(`leaves a list item with no letter in ${name} to the page direction`, () => {
      // The second item's only letter is in the item nested in it.
      const view = editor(extensions(), 0, '- \n- 12\n  - ب\n- a').view.dom;

      assert.deepEqual(
        [...view.querySelectorAll('li')].map((item) => item.getAttribute('dir')),
        [null, null, 'auto', 'auto'],
      );
    });

    it(`keeps the dir out of the document and the Markdown of ${name}`, () => {
      const withDirection = editor(extensions(), 0);
      const without = editor(
        extensions().filter((extension) => extension.name !== 'blockDirection'),
        1,
      );

      assert.ok(withDirection.view.dom.querySelector('[dir]'));
      assert.equal(without.view.dom.querySelector('[dir]'), null);
      assert.deepEqual(withDirection.getJSON(), without.getJSON());
      assert.equal(withDirection.getHTML(), without.getHTML());
      assert.equal(
        withDirection.storage.markdown.getMarkdown(),
        without.storage.markdown.getMarkdown(),
      );
    });
  }
});

describe('list indent in the editors', () => {
  const css = readFileSync(new URL('../../../app/globals.css', import.meta.url), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    '',
  );
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector!.trim(),
    body: body!,
  }));
  const declares = (element: Element, property: string) =>
    rules.some(({ selector, body }) => {
      const value = new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`).exec(body)?.[1]?.trim();
      if (!value || value === '0') return false;
      try {
        return element.matches(selector);
      } catch {
        return false;
      }
    });

  it('sits on each item, whose own direction then places the marker', () => {
    const { document: page } = new JSDOM(`
      <div class="md-content ProseMirror"><ul><li><p>a</p><ol><li><p>b</p></li></ol></li></ul></div>
      <div class="document-prose"><div class="md-content ProseMirror">
        <ol><li><p>c</p></li></ol>
      </div></div>`).window;

    for (const list of page.querySelectorAll('ul, ol')) {
      assert.equal(declares(list, 'padding-inline-start'), false, list.outerHTML);
      for (const item of list.querySelectorAll(':scope > li'))
        assert.equal(declares(item, 'margin-inline-start'), true, item.outerHTML);
    }
  });
});
