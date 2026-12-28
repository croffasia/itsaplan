import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { IssuePatch, IssueRelations } from '@/lib/api/endpoints/issues';
import { useEditorKey } from './useEditorKey';

// A live refresh can replace the editor while a file uploads. Keep the original
// issue id but read the latest editor, including typing that has not been saved.
export function useDescriptionEmbeds(
  issue: Pick<IssueRelations, 'id' | 'description'> | null,
  patch: (fields: IssuePatch) => void,
) {
  const descKey = useEditorKey(issue?.description);
  const editorKey = `desc-${issue?.id}-${descKey.key}`;
  const [mounted, setMounted] = useState<{ key: string; editor: Editor | null } | null>(null);
  // The old editor can outlive its React key until Tiptap destroys it.
  const editor = mounted?.key === editorKey ? mounted.editor : null;
  function setDescEditor(editor: Editor | null) {
    setMounted({ key: editorKey, editor });
  }

  const append = useRef<((issueId: number, snippet: string) => void) | null>(null);
  useLayoutEffect(() => {
    append.current = (issueId, snippet) => {
      if (issue?.id !== issueId || editor?.isDestroyed) return;
      const current = (editor ? editor.storage.markdown.getMarkdown() : issue.description).trim();
      patch({ description: current ? `${current}\n\n${snippet}` : snippet });
    };
    return () => {
      append.current = null;
    };
  }, [issue, editor, patch]);

  function appendToDescription(snippet: string) {
    if (issue) append.current?.(issue.id, snippet);
  }

  return { editorKey, descriptionSaved: descKey.saved, setDescEditor, appendToDescription };
}
