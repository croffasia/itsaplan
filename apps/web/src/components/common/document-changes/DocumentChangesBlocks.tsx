'use client';

import { EditorContent, useEditor } from '@tiptap/react';
import { documentDiffExtensions, documentExtensions, type DiffNode } from '@repo/editor';
import { CodeBlock } from '@/components/common/editor/tiptap-code-block';
import { BlockDirection } from '@/components/common/editor/tiptap-block-direction';

const extensions = [
  ...documentExtensions({ codeBlock: CodeBlock }),
  ...documentDiffExtensions,
  BlockDirection,
];

// Blocks of a comparison, read only, in the type of a Docs page.
export default function DocumentChangesBlocks({ blocks }: { blocks: DiffNode[] }) {
  const editor = useEditor(
    {
      extensions,
      content: { type: 'doc', content: blocks },
      editable: false,
      immediatelyRender: false,
      editorProps: { attributes: { class: 'md-content' } },
    },
    [blocks],
  );
  return (
    <div className="document-prose">
      <EditorContent editor={editor} />
    </div>
  );
}
