import { Extension } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

const BLOCKS = new Set(['listItem', 'taskItem', 'blockquote']);
const LETTER = /\p{L}/u;
const RIGHT_TO_LEFT =
  /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;
const blockDirectionKey = new PluginKey<DecorationSet>('blockDirection');

// From the first letter of the block's own text. The blocks nested in it are left out:
// each gets a direction of its own.
function direction(block: ProseMirrorNode): 'rtl' | 'ltr' | undefined {
  let letter: string | undefined;
  block.descendants((node) => {
    if (letter || BLOCKS.has(node.type.name)) return false;
    if (node.isText) letter = LETTER.exec(node.text ?? '')?.[0];
    return !letter;
  });
  if (!letter) return undefined;
  return RIGHT_TO_LEFT.test(letter) ? 'rtl' : 'ltr';
}

// A list marker, a task checkbox and a quote border follow the direction of their block,
// so each list item and quote takes the direction of its own text. Not `dir="auto"`: a
// task item's hidden checkbox label, in English, comes before its text. A block with no
// letter gets no `dir` and takes the direction of the block it is in.
function directions(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    const dir = BLOCKS.has(node.type.name) ? direction(node) : undefined;
    if (dir) decorations.push(Decoration.node(pos, pos + node.nodeSize, { dir }));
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
