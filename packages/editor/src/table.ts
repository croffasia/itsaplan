import { getHTMLFromFragment, type Attributes } from '@tiptap/core';
import { Table, TableCell, TableHeader } from '@tiptap/extension-table';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { MarkdownState } from './markdown-state';
import { MAX_CELL_SPAN, MAX_COLUMN_WIDTH, integerIn } from './rules';

// A cell read from HTML keeps the spans and widths a page may hold.
function cellAttributes(parent: Attributes): Attributes {
  const span = (name: 'colspan' | 'rowspan') => ({
    ...parent[name],
    parseHTML: (element: HTMLElement) => integerIn(element.getAttribute(name), 1, MAX_CELL_SPAN),
  });
  return {
    ...parent,
    colspan: span('colspan'),
    rowspan: span('rowspan'),
    colwidth: {
      ...parent.colwidth,
      parseHTML: (element) => {
        const widths = parent.colwidth!.parseHTML!(element) as number[] | null;
        const allowed = widths?.every((width) => width >= 1 && width <= MAX_COLUMN_WIDTH);
        return allowed && widths!.length <= MAX_CELL_SPAN ? widths : null;
      },
    },
  };
}

export const DocumentTableCell = TableCell.extend({
  addAttributes() {
    return cellAttributes(this.parent!() as Attributes);
  },
});

export const DocumentTableHeader = TableHeader.extend({
  addAttributes() {
    return cellAttributes(this.parent!() as Attributes);
  },
});

// A pipe table can only represent a single paragraph per cell. Other blocks
// need HTML even when the cell holds only one (e.g. a list or a block image).
function isPipeTable(table: ProseMirrorNode): boolean {
  let plain = true;
  table.forEach((row, _offset, rowIndex) => {
    row.forEach((cell) => {
      const isHeaderCell = cell.type.name === 'tableHeader';
      const inHeaderRow = rowIndex === 0;
      if (
        isHeaderCell !== inHeaderRow ||
        cell.attrs.colspan > 1 ||
        cell.attrs.rowspan > 1 ||
        cell.childCount !== 1 ||
        cell.firstChild?.type.name !== 'paragraph'
      ) {
        plain = false;
      }
    });
  });
  return plain;
}

// A "|" in a cell — typed as text, inside inline code, or part of a link URL —
// would end the cell when the markdown is read back, so every pipe the cell wrote
// is escaped. It is escaped after the fact rather than before: the serializer
// escapes a backslash of its own, which would turn "\|" into a literal backslash.
function writeCell(state: MarkdownState, content: ProseMirrorNode) {
  const start = state.out.length;
  state.renderInline(content);
  state.out = state.out.slice(0, start) + state.out.slice(start).replaceAll('|', '\\|');
}

const ALIGNMENT_RULE: Record<string, string> = { left: ':---', center: ':---:', right: '---:' };

// tiptap-markdown serializes a table itself, but writes each cell's content
// unescaped. This replaces its serializer with one that escapes the pipes.
export const MarkdownTable = Table.extend({
  addStorage() {
    return {
      markdown: {
        serialize(state: MarkdownState, node: ProseMirrorNode) {
          if (!isPipeTable(node)) {
            const html = getHTMLFromFragment(Fragment.from(node), node.type.schema);
            // Blank lines inside code would end the HTML block when Markdown is parsed again.
            state.write(html.replaceAll('\n', '&#10;'));
            state.closeBlock(node);
            return;
          }
          state.inTable = true;
          node.forEach((row, _offset, rowIndex) => {
            state.write('| ');
            row.forEach((cell, _cellOffset, column) => {
              if (column) state.write(' | ');
              // A cell that holds only a mention has no text but still has content.
              const content = cell.firstChild;
              if (content?.childCount) writeCell(state, content);
            });
            state.write(' |');
            state.ensureNewLine();
            if (rowIndex === 0) {
              const rules: string[] = [];
              row.forEach((cell) => rules.push(ALIGNMENT_RULE[cell.attrs.align] ?? '---'));
              state.write(`|${rules.map((rule) => ` ${rule} |`).join('')}`);
              state.ensureNewLine();
            }
          });
          state.closeBlock(node);
          state.inTable = false;
        },
        parse: {},
      },
    };
  },
});
