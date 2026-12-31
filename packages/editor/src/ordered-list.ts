import type { Attributes } from '@tiptap/core';
import { OrderedList } from '@tiptap/extension-list';
import { MAX_LIST_START, ORDERED_LIST_TYPES, integerIn } from './rules';

// A list read from HTML keeps the start and the type a page may hold, and is numbered from 1
// without them.
export const DocumentOrderedList = OrderedList.extend({
  addAttributes() {
    const parent = this.parent!() as Attributes;
    return {
      ...parent,
      start: {
        ...parent.start,
        parseHTML: (element) => integerIn(element.getAttribute('start'), 0, MAX_LIST_START),
      },
      type: {
        ...parent.type,
        parseHTML: (element) => {
          const type = parent.type!.parseHTML!(element);
          return ORDERED_LIST_TYPES.includes(type) ? type : null;
        },
      },
    };
  },
});
