'use client';

import type { DocumentAction, DocumentActionContext } from '@/utils/documentExtensions';

// A self-hosted instance adds no actions to a page. The hosted build can return its own for the
// page `context` names; it is null where no page is open for editing.
export default function useDocumentActions(
  _context: DocumentActionContext | null,
): DocumentAction[] {
  return [];
}
