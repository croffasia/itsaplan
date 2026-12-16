import { Extension } from '@tiptap/core';
import { ReactRenderer, type Editor as ReactEditor } from '@tiptap/react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { issuePath, splitProjectRef } from '@/utils/paths';
import { splitIssueRefs } from './issueRef';
import { REFRESH_DECORATIONS } from './refreshDecorations';
import IssueRefChip from './IssueRefChip';

// The issue a link names, which a share page's link leaves out.
export type IssueRefTarget = { projectRef: string; sequence: number };

type IssueRefOptions = {
  // The workspace the links open in.
  ws: () => string;
  // Project refs of one team: an identifier names a project by its key within the team.
  refs: () => readonly string[];
  open: (href: string, issue: IssueRefTarget | null) => void;
  // Read-only text shows the issue's state and title. Editable text keeps the
  // identifier as typed, so the caret moves through characters that are all there.
  rich: () => boolean;
};

const key = new PluginKey<DecorationSet>('issueRef');

function targetOf(anchor: Element): IssueRefTarget | null {
  const projectRef = anchor.getAttribute('data-project-ref');
  const sequence = Number(anchor.getAttribute('data-sequence'));
  return projectRef && sequence ? { projectRef, sequence } : null;
}

export const IssueRef = Extension.create<IssueRefOptions>({
  name: 'issueRef',

  addOptions() {
    return { ws: () => '', refs: () => [], open: () => undefined, rich: () => false };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const editor = this.editor as ReactEditor;
    const renderers = new Map<Node, ReactRenderer>();

    function build(doc: ProseMirrorNode) {
      const refByKey = new Map(options.refs().map((ref) => [splitProjectRef(ref).key, ref]));
      if (refByKey.size === 0) return DecorationSet.empty;
      const keys = [...refByKey.keys()];
      const rich = options.rich();
      const decorations: Decoration[] = [];
      doc.descendants((node, pos) => {
        if (node.type.name === 'codeBlock') return false;
        if (!node.isText || !node.text) return;
        if (node.marks.some((mark) => mark.type.name === 'code' || mark.type.name === 'link'))
          return;
        let from = pos;
        for (const part of splitIssueRefs(node.text, keys)) {
          if (part.kind === 'text') {
            from += part.text.length;
            continue;
          }
          const to = from + part.key.length + 1 + String(part.sequence).length;
          const projectRef = refByKey.get(part.key)!;
          const href = issuePath(options.ws(), projectRef, part.sequence);
          if (rich) {
            decorations.push(
              Decoration.inline(from, to, { class: 'issue-ref-source', 'aria-hidden': 'true' }),
              Decoration.widget(
                from,
                () => {
                  const renderer = new ReactRenderer(IssueRefChip, {
                    editor,
                    as: 'span',
                    props: { projectRef, sequence: part.sequence },
                  });
                  renderer.element.setAttribute('data-issue-ref', '');
                  renderers.set(renderer.element, renderer);
                  return renderer.element;
                },
                {
                  side: -1,
                  key: `issue-ref:${part.key}-${part.sequence}`,
                  ignoreSelection: true,
                  stopEvent: () => true,
                  destroy: (dom) => {
                    renderers.get(dom)?.destroy();
                    renderers.delete(dom);
                  },
                },
              ),
            );
          } else {
            decorations.push(
              Decoration.inline(from, to, {
                nodeName: 'a',
                class: 'issue-ref',
                href,
                'data-project-ref': projectRef,
                'data-sequence': String(part.sequence),
              }),
            );
          }
          from = to;
        }
      });
      return DecorationSet.create(doc, decorations);
    }

    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: (_, state) => build(state.doc),
          apply: (tr, previous) =>
            tr.docChanged || tr.getMeta(REFRESH_DECORATIONS)
              ? build(tr.doc)
              : previous.map(tr.mapping, tr.doc),
        },
        props: {
          decorations: (state) => key.getState(state),
          handleDOMEvents: {
            // While the field is being edited a click places the caret. Before that,
            // the same click opens the issue; preventDefault keeps the editor from
            // taking focus and swapping the chip away under the pointer.
            mousedown(view, event) {
              if (view.editable && view.hasFocus()) return false;
              if (!(event.target instanceof Element)) return false;
              const anchor = event.target.closest('a.issue-ref');
              if (!anchor || event.metaKey || event.ctrlKey || event.button !== 0) return false;
              event.preventDefault();
              const href = anchor.getAttribute('href');
              if (href) options.open(href, targetOf(anchor));
              return true;
            },
          },
          handleClick(view, _pos, event) {
            if (event.defaultPrevented || view.editable) return false;
            if (!(event.target instanceof Element)) return false;
            const anchor = event.target.closest('a.issue-ref');
            if (!anchor || event.metaKey || event.ctrlKey || event.button !== 0) return false;
            event.preventDefault();
            const href = anchor.getAttribute('href');
            if (href) options.open(href, targetOf(anchor));
            return true;
          },
        },
      }),
    ];
  },
});
