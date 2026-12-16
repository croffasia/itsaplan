import type { Editor } from '@tiptap/react';

// A transaction carrying this meta asks EditorSelectionMenu to open its link field.
export const EDIT_LINK = 'editLink';

// Selects the whole link `anchor` belongs to, or the image it wraps, and opens the link
// field over it.
export function editLink(editor: Editor, anchor: HTMLElement) {
  if (editor.isDestroyed || !editor.isEditable) return;
  const position = editor.view.posAtDOM(anchor, 0);
  const chain = editor.chain().focus();
  if (editor.state.doc.nodeAt(position)?.type.name === 'image') chain.setNodeSelection(position);
  else chain.setTextSelection(position).extendMarkRange('link');
  chain.setMeta(EDIT_LINK, true).run();
}
