import { Node } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { MarkdownState } from './markdown-state';
import { fileContentType, fileSize, isSafeDocumentImageSource } from './rules';

export type DocumentFileAttributes = {
  src: string;
  name: string;
  size: number | null;
  contentType: string | null;
};

export type DocumentFileOptions = {
  // A file whose src fails it is not read from HTML or Markdown.
  isAllowedSrc: (src: string) => boolean;
};

// A blank line would end the raw HTML block early, so whitespace runs become one space.
const escapeHtml = (value: string) =>
  value
    .replaceAll(/\s+/g, ' ')
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

// A file uploaded to a page that is not an image: a block with its name, size and a
// link to it. Markdown has no syntax for it, so it is written as raw HTML around a plain
// link, which a reader of the Markdown or of an export can still follow.
export const DocumentFile = Node.create<DocumentFileOptions>({
  name: 'file',
  group: 'block',
  atom: true,
  draggable: true,

  addOptions() {
    return { isAllowedSrc: isSafeDocumentImageSource };
  },

  addAttributes() {
    return {
      src: { default: '' },
      name: { default: '' },
      size: { default: null },
      contentType: { default: null },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-file]',
        getAttrs: (element: HTMLElement) => {
          const link = element.querySelector('a[href]');
          const src = link?.getAttribute('href');
          if (!src || !this.options.isAllowedSrc(src)) return false;
          return {
            src,
            name: (link?.textContent ?? '').trim().slice(0, 1_000),
            size: fileSize(element.getAttribute('data-size')),
            contentType: fileContentType(element.getAttribute('data-type')),
          };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as DocumentFileAttributes;
    return [
      'div',
      {
        'data-file': '',
        ...(attrs.size != null ? { 'data-size': String(attrs.size) } : {}),
        ...(attrs.contentType ? { 'data-type': attrs.contentType } : {}),
      },
      ['a', { href: attrs.src }, attrs.name || attrs.src],
    ];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: ProseMirrorNode) {
          const { src, name, size, contentType } = node.attrs as DocumentFileAttributes;
          const sizeAttribute = size != null ? ` data-size="${size}"` : '';
          const typeAttribute = contentType ? ` data-type="${escapeHtml(contentType)}"` : '';
          state.write(
            `<div data-file${sizeAttribute}${typeAttribute}><a href="${escapeHtml(src)}">${escapeHtml(name || src)}</a></div>`,
          );
          state.closeBlock(node);
        },
        parse: {},
      },
    };
  },
});
