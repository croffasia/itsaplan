import { useCallback } from 'react';
import { useDocumentNavigation } from '@/hooks/useDocumentNavigation';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useDocumentLinks } from '../context/documentLinks';

const defaults = { search: '' };

// The rail's search text, kept for the session. A new page clears it, so the page shows in the tree.
// Under Home one rail serves every project of the workspace, so it keeps one text for all of them.
export function useDocumentsSearch(projectKey: string) {
  const ws = useWorkspaceSlug();
  const { inHome } = useDocumentLinks();
  const [value, setValue] = useDocumentNavigation(
    inHome ? `${ws}/-` : projectKey,
    'list',
    defaults,
  );
  const setSearch = useCallback((search: string) => setValue({ search }), [setValue]);
  return [value.search, setSearch] as const;
}
