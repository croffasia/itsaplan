import { createContext } from 'react';
import type { Editor } from '@tiptap/core';

export const htmlBlockKind = 'html-attachment';
export const DocumentAssetPage = createContext<{ spaceKey: string; documentId: number } | null>(
  null,
);

export function insertHtmlBlock(editor: Editor, assetId: string) {
  if (editor.isDestroyed || !editor.isEditable) return;
  editor
    .chain()
    .focus()
    .insertContent({
      type: 'documentBlock',
      attrs: { kind: htmlBlockKind, ref: assetId },
    })
    .run();
}

export function removeHtmlBlocks(editor: Editor, assetId: string) {
  if (editor.isDestroyed || !editor.isEditable) return;
  const { tr, doc } = editor.state;
  doc.descendants((node, pos) => {
    if (
      node.type.name === 'documentBlock' &&
      node.attrs.kind === htmlBlockKind &&
      node.attrs.ref === assetId
    ) {
      tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + node.nodeSize));
    }
  });
  if (tr.docChanged) editor.view.dispatch(tr);
}
