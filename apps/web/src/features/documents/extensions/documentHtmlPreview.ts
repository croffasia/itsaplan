import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { ReactRenderer, type Editor } from '@tiptap/react';
import { isSafeDocumentImageSource } from '@repo/editor';
import { HtmlPreview } from '@/components/common/attachments/HtmlPreview';

export const isHtmlFile = (name: string) => /\.html?$/i.test(name);

export function htmlAssetLink(asset: { url: string; filename: string }) {
  return {
    type: 'paragraph',
    content: [
      {
        type: 'text',
        text: asset.filename,
        marks: [{ type: 'link', attrs: { href: asset.url } }],
      },
    ],
  };
}

export function htmlAsset(node: ProseMirrorNode, documentId: number) {
  const text = node.firstChild;
  if (
    node.type.name !== 'paragraph' ||
    node.childCount !== 1 ||
    !text?.text ||
    !isHtmlFile(text.text)
  )
    return null;
  const href = text.marks.find((mark) => mark.type.name === 'link')?.attrs.href;
  if (!isSafeDocumentImageSource(href) || !href.startsWith('/protected-media/')) return null;
  const path = href.replace(/^\/protected-media\/projects\/[^/]+\//, '/protected-media/');
  if (!path.startsWith(`/protected-media/documents/${documentId}/assets/`)) return null;
  return { url: path, filename: text.text };
}

// Only the linked paragraph is stored, so Markdown readers can download the file.
export function documentHtmlPreview(editor: Editor, documentId: number) {
  const key = new PluginKey<DecorationSet>('documentHtmlPreview');
  function build(doc: ProseMirrorNode) {
    const widgets: Decoration[] = [];
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return;
      const asset = htmlAsset(node, documentId);
      if (!asset) return false;
      let renderer: ReactRenderer | undefined;
      widgets.push(
        Decoration.widget(
          pos + node.nodeSize,
          () => {
            renderer = new ReactRenderer(HtmlPreview, { editor, props: asset });
            return renderer.element;
          },
          {
            key: JSON.stringify(asset),
            side: -1,
            stopEvent: () => true,
            ignoreSelection: true,
            destroy: () => renderer?.destroy(),
          },
        ),
      );
      return false;
    });
    return DecorationSet.create(doc, widgets);
  }
  return new Plugin({
    key,
    state: {
      init: (_, state) => build(state.doc),
      apply: (tr, prev) => (tr.docChanged ? build(tr.doc) : prev),
    },
    props: { decorations: (state) => key.getState(state) },
  });
}
