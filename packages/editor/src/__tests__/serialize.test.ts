import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { Editor, type JSONContent } from '@tiptap/core';
import { JSDOM } from 'jsdom';
import { Markdown } from 'tiptap-markdown';
import { documentExtensions } from '../document';
import { markdownToDocumentJson } from '../markdown';

// The Markdown the web editor writes for a page: what the api, MCP and agents read.

const globals = ['window', 'document', 'navigator', 'Node', 'NodeFilter', 'HTMLElement'] as const;
const previous = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
beforeAll(() => {
  const { window } = new JSDOM('<!doctype html>');
  for (const name of globals)
    Object.defineProperty(globalThis, name, { configurable: true, value: window[name] });
});
afterAll(() => {
  globals.forEach((name, index) => {
    const descriptor = previous[index];
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
});

function markdown(content: JSONContent): string {
  const editor = new Editor({
    extensions: [...documentExtensions(), Markdown.configure({ html: true })],
    content,
  });
  const storage = editor.storage as unknown as { markdown: { getMarkdown: () => string } };
  const result = storage.markdown.getMarkdown();
  editor.destroy();
  return result;
}

const paragraph = (content: JSONContent[], textAlign: string | null = null) => ({
  type: 'paragraph',
  attrs: { textAlign },
  content,
});
const cell = (type: string, align: string | null, content: JSONContent[]) => ({
  type,
  attrs: { align },
  content: [paragraph(content)],
});

describe('document Markdown', () => {
  it("writes an extension's block as an empty element between blocks", () => {
    expect(
      markdown({
        type: 'doc',
        content: [
          paragraph([{ type: 'text', text: 'before' }]),
          { type: 'documentBlock', attrs: { kind: 'template', ref: 'a1' } },
          paragraph([{ type: 'text', text: 'after' }]),
        ],
      }),
    ).toBe('before\n\n<div data-document-block="template" data-ref="a1"></div>\n\nafter');
  });

  it('keeps a mention that fills a table cell and the column alignment', () => {
    expect(
      markdown({
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  cell('tableHeader', 'left', [{ type: 'text', text: 'Who' }]),
                  cell('tableHeader', 'center', [{ type: 'text', text: 'Role' }]),
                  cell('tableHeader', null, [{ type: 'text', text: 'Note' }]),
                ],
              },
              {
                type: 'tableRow',
                content: [
                  cell('tableCell', 'left', [{ type: 'mention', attrs: { username: 'alice' } }]),
                  cell('tableCell', 'center', [{ type: 'text', text: 'owner' }]),
                  cell('tableCell', null, []),
                ],
              },
            ],
          },
        ],
      }),
    ).toBe('| Who | Role | Note |\n| :--- | :---: | --- |\n| @alice | owner |  |\n');
  });

  const blocks: JSONContent[] = [
    {
      type: 'bulletList',
      content: ['one', 'two'].map((text) => ({
        type: 'listItem',
        content: [paragraph([{ type: 'text', text }])],
      })),
    },
    {
      type: 'codeBlock',
      attrs: { language: 'ts' },
      content: [{ type: 'text', text: 'one\n\ntwo' }],
    },
    { type: 'image', attrs: { src: 'https://example.org/shot.png', alt: 'shot.png', width: 200 } },
  ];
  for (const block of blocks) {
    it(`keeps a lone ${block.type} in its table cell through a Markdown round trip`, () => {
      const content = {
        type: 'doc',
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [cell('tableHeader', null, [{ type: 'text', text: 'Title' }])],
              },
              { type: 'tableRow', content: [{ type: 'tableCell', content: [block] }] },
            ],
          },
          paragraph([{ type: 'text', text: 'after' }]),
        ],
      };
      const saved = markdown(content);
      const editor = new Editor({
        extensions: [
          ...documentExtensions(),
          Markdown.configure({ html: true, linkify: true, breaks: true }),
        ],
        content: saved,
      });
      try {
        const expected = editor.schema.nodeFromJSON(content).toJSON();
        expect(editor.getJSON()).toEqual(expected);
        expect(markdownToDocumentJson(saved, window)).toEqual(expected);
      } finally {
        editor.destroy();
      }
    });
  }

  it('writes an aligned paragraph and heading as HTML and a plain one as Markdown', () => {
    expect(
      markdown({
        type: 'doc',
        content: [
          paragraph(
            [
              { type: 'text', text: 'Centered ' },
              { type: 'mention', attrs: { username: 'bob' } },
            ],
            'center',
          ),
          {
            type: 'heading',
            attrs: { level: 2, textAlign: 'right' },
            content: [{ type: 'text', text: 'Right' }],
          },
          paragraph([{ type: 'text', text: 'Plain', marks: [{ type: 'bold' }] }]),
        ],
      }),
    ).toBe(
      '<p style="text-align: center;">Centered <span data-mention="bob" class="mention">@bob</span></p>\n\n' +
        '<h2 style="text-align: right;">Right</h2>\n\n**Plain**',
    );
  });

  it('ends an image block, so a table after it is still a table', () => {
    const image = { type: 'image', attrs: { src: '/media/attachments/f-1/raw', alt: 'shot.png' } };
    const row = (type: string) => ({
      type: 'tableRow',
      content: [cell(type, null, [{ type: 'text', text: 'a' }])],
    });
    expect(
      markdown({
        type: 'doc',
        content: [
          image,
          { type: 'table', content: [row('tableHeader'), row('tableCell')] },
          { ...image, attrs: { ...image.attrs, width: 200 } },
          paragraph([{ type: 'text', text: 'after' }]),
        ],
      }),
    ).toBe(
      '![shot.png](/media/attachments/f-1/raw)\n\n| a |\n| --- |\n| a |\n\n' +
        '<img src="/media/attachments/f-1/raw" alt="shot.png" width="200">\n\nafter',
    );
  });

  it('writes a linked image as an image inside a link', () => {
    const image = {
      type: 'image',
      attrs: { src: '/media/a(1).png', alt: 'a', href: 'https://x.y/p(1)' },
    };
    expect(
      markdown({
        type: 'doc',
        content: [image, { ...image, attrs: { ...image.attrs, width: 200 } }],
      }),
    ).toBe(
      '[![a](/media/a\\(1\\).png)](https://x.y/p\\(1\\))\n\n' +
        '<a href="https://x.y/p(1)"><img src="/media/a(1).png" alt="a" width="200"></a>',
    );
  });
});
