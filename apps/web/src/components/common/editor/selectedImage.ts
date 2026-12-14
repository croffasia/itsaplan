import { NodeSelection, type EditorState } from '@tiptap/pm/state';

// The image the selection holds, if it holds one. An image is a block and takes no link
// mark, so its link is its own `href` attribute.
export function selectedImage(state: EditorState) {
  const { selection } = state;
  return selection instanceof NodeSelection && selection.node.type.name === 'image'
    ? selection.node
    : null;
}
