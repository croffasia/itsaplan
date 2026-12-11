import { Node, mergeAttributes } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { MarkdownState } from './markdown-state';
import { isDocumentBlockKind, isDocumentBlockRef } from './rules';

// A block that an extension of the instance draws: `kind` names the extension, `ref` the block
// there. The page keeps only the two, so it keeps the block where nothing draws it. In Markdown
// it is an empty element; a reader that expands it puts the block's text inside, which the
// editor skips when it reads the Markdown back.
export const DocumentBlock = Node.create({
  name: 'documentBlock',
  group: 'block',
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      kind: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-document-block') ?? '',
        renderHTML: (attributes) => ({ 'data-document-block': attributes.kind }),
      },
      ref: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-ref') ?? '',
        renderHTML: (attributes) => ({ 'data-ref': attributes.ref }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-document-block]',
        getAttrs: (element: HTMLElement) =>
          isDocumentBlockKind(element.getAttribute('data-document-block')) &&
          isDocumentBlockRef(element.getAttribute('data-ref'))
            ? null
            : false,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes)];
  },

  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: ProseMirrorNode) {
          state.write(documentBlockMarkdown(String(node.attrs.kind), String(node.attrs.ref)));
          state.closeBlock(node);
        },
      },
    };
  },
});

// The element that stands for a block in Markdown, with `text` inside when a reader expands it.
// Kind and ref are checked first, so nothing else reaches the HTML.
export function documentBlockMarkdown(kind: string, ref: string, text = ''): string {
  if (!isDocumentBlockKind(kind) || !isDocumentBlockRef(ref)) return '';
  const open = `<div data-document-block="${kind}" data-ref="${ref}">`;
  return text.trim() ? `${open}\n\n${text.trim()}\n\n</div>` : `${open}</div>`;
}
