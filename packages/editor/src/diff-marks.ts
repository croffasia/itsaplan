import { Extension, Mark } from '@tiptap/core';
import { DOCUMENT_BLOCK_TYPES } from './rules';

// What a comparison of two versions of a page draws with (diffDocuments): the words taken out
// and put in, and the state of each block that changed. Only the comparison's own editor knows
// them; a page never holds them.

const diffMark = (name: string, tag: string) =>
  Mark.create({
    name,
    addAttributes: () => ({ code: { default: false, rendered: false } }),
    renderHTML: ({ mark }) =>
      mark.attrs.code
        ? [tag, { class: `doc-${tag}` }, ['code', 0]]
        : [tag, { class: `doc-${tag}` }, 0],
  });

const DiffInsert = diffMark('diffInsert', 'ins');
const DiffDelete = diffMark('diffDelete', 'del');

const DiffBlock = Extension.create({
  name: 'diffBlock',
  addGlobalAttributes() {
    return [
      {
        types: [
          ...DOCUMENT_BLOCK_TYPES,
          'listItem',
          'taskItem',
          'tableRow',
          'tableCell',
          'tableHeader',
        ],
        attributes: {
          diff: {
            default: null,
            renderHTML: (attributes) => (attributes.diff ? { 'data-diff': attributes.diff } : {}),
          },
        },
      },
    ];
  },
});

export const documentDiffExtensions = [DiffInsert, DiffDelete, DiffBlock];
