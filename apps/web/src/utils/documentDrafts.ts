// Recovery copies of Docs pages with unsaved changes: useDocumentDraft keeps the title and text
// in localStorage, useDocumentCollaboration the unsent steps in this tab's sessionStorage.
export const DOCUMENT_DRAFT_PREFIX = 'itsaplan:document-draft:';
export const DOCUMENT_STEPS_PREFIX = 'document-steps:';

export function clearDocumentDrafts() {
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(DOCUMENT_DRAFT_PREFIX)) localStorage.removeItem(key);
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(DOCUMENT_STEPS_PREFIX)) sessionStorage.removeItem(key);
  } catch {
    // Storage disabled: there is nothing stored to clear.
  }
}
