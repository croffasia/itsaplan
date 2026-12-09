import { useCallback, useEffect } from 'react';
import { useShell } from '@/context/shellContext';

// Opens an issue of a home list in the side panel over the page. The panel needs the
// issue's project, so the Shell loads it first; leaving the page drops it.
export function useOpenHomeIssue() {
  const { focusProject, onOpenIssue } = useShell();
  useEffect(() => () => focusProject(null), [focusProject]);
  return useCallback(
    (projectRef: string, issueId: number) => {
      focusProject(projectRef);
      onOpenIssue(issueId, 'panel');
    },
    [focusProject, onOpenIssue],
  );
}
