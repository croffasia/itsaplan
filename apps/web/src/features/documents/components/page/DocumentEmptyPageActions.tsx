'use client';

import { type Editor, useEditorState } from '@tiptap/react';
import { useDocumentActions } from '@/cloud';
import { useDocumentActionDialog } from '../../hooks/useDocumentActionDialog';

// Every way a page is made ends on an empty page, so what an edition offers for a new page shows
// here while the page has no text.
export default function DocumentEmptyPageActions({
  editor,
  projectKey,
  documentId,
}: {
  editor: Editor;
  projectKey: string;
  documentId: number;
}) {
  const actions = useDocumentActions({ projectKey, documentId }).filter((action) =>
    action.places.includes('empty'),
  );
  const empty = useEditorState({ editor, selector: ({ editor: current }) => current.isEmpty });
  const { run, dialog } = useDocumentActionDialog();

  return (
    <>
      {empty && actions.length > 0 && (
        <div className="-ms-2.5 mt-2 flex flex-wrap gap-1 print:hidden">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              className="inline-flex h-8 items-center gap-2 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4"
              onClick={() => run(action, editor)}
            >
              <action.icon />
              {action.label}
            </button>
          ))}
        </div>
      )}
      {dialog}
    </>
  );
}
