// Recovery copies of Docs pages with unsaved changes, kept by useDocumentDraft.
export const DOCUMENT_DRAFT_PREFIX = 'itsaplan:document-draft:';

export function clearDocumentDrafts() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(DOCUMENT_DRAFT_PREFIX)) localStorage.removeItem(key);
  } catch {
    // Storage disabled: there is nothing stored to clear.
  }
}
