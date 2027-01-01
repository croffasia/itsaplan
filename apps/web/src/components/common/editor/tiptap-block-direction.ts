import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const BLOCKS = new Set(['listItem', 'taskItem', 'blockquote']);
const LETTER = /\p{L}/u;
const blockDirectionKey = new PluginKey<DecorationSet>('blockDirection');

// The blocks nested in it are left out: they get a `dir` of their own, which the
// browser skips when it reads this block's direction.
function hasLetter(block: ProseMirrorNode): boolean {
  let found = false;
  block.descendants((node) => {
    if (found || BLOCKS.has(node.type.name)) return false;
    if (node.isText && LETTER.test(node.text ?? '')) found = true;
    return !found;
  });
  return found;
}

// A list marker and a quote border follow the direction of their block, so each list item
// and quote takes its direction from its own text. A block with no letter gets no `dir`
// and follows the page: `auto` would make it left to right.
function directions(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (BLOCKS.has(node.type.name) && hasLetter(node))
      decorations.push(Decoration.node(pos, pos + node.nodeSize, { dir: 'auto' }));
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, decorations);
}

// A decoration, so the `dir` is in the editor view only, not in the document or its
// Markdown.
export const BlockDirection = Extension.create({
  name: 'blockDirection',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: blockDirectionKey,
        state: {
          init: (_, state) => directions(state.doc),
          apply: (tr, previous) => (tr.docChanged ? directions(tr.doc) : previous),
        },
        props: { decorations: (state) => blockDirectionKey.getState(state) },
      }),
    ];
  },
});
