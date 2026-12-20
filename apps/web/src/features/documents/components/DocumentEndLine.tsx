'use client';

import { type Editor, useEditorState } from '@tiptap/react';

// A page has no trailing paragraph (documentExtensions turns it off for collaboration), so a
// page that ends on a diagram, an image or a table has no line under it to click. A click in
// the space under the last block adds that line.
export default function DocumentEndLine({ editor }: { editor: Editor }) {
  const endsOnText = useEditorState({
    editor,
    selector: ({ editor: current }) => current.state.doc.lastChild?.type.name === 'paragraph',
  });
  if (endsOnText) return null;

  return (
    <div
      aria-hidden
      className="absolute inset-x-0 top-full h-14 cursor-text"
      onMouseDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        editor
          .chain()
          .insertContentAt(editor.state.doc.content.size, { type: 'paragraph' })
          .focus('end')
          .run();
      }}
    />
  );
}
