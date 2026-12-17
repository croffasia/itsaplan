import type { ChainedCommands, Editor } from '@tiptap/react';

// The code block language EditorMermaidBlock draws as a diagram.
const MERMAID = 'mermaid';

// A new diagram draws at once and shows how its source is written.
const SAMPLE = 'flowchart LR\n  A[Start] --> B[Finish]';

export function isDiagram(editor: Editor): boolean {
  return editor.isActive('codeBlock', { language: MERMAID });
}

// A code block switches between its code and its diagram. Any other line becomes a diagram, with
// the sample when it is empty.
export function toggleDiagram(editor: Editor, chain: ChainedCommands = editor.chain().focus()) {
  if (editor.isActive('codeBlock')) {
    return chain
      .updateAttributes('codeBlock', { language: isDiagram(editor) ? null : MERMAID })
      .run();
  }
  return chain
    .setCodeBlock({ language: MERMAID })
    .command(({ tr }) => {
      if (!tr.selection.$from.parent.textContent) tr.insertText(SAMPLE);
      return true;
    })
    .run();
}
