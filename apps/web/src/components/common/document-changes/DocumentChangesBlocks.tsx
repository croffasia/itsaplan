'use client';

import { EditorContent, useEditor } from '@tiptap/react';
import { documentDiffExtensions, documentExtensions, type DiffNode } from '@repo/editor';
import { CodeBlock } from '@/components/common/editor/tiptap-code-block';

const extensions = [...documentExtensions({ codeBlock: CodeBlock }), ...documentDiffExtensions];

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
