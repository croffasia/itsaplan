import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { IssuePatch, IssueRelations } from '@/lib/api/endpoints/issues';

// A live refresh can replace the editor while a file uploads. Keep the original
// issue id but read the latest editor, including typing that has not been saved.
export function useDescriptionEmbeds(
  issue: Pick<IssueRelations, 'id' | 'description'> | null,
  patch: (fields: IssuePatch) => void,
) {
  const [editor, setDescEditor] = useState<Editor | null>(null);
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

  return { setDescEditor, appendToDescription };
}
