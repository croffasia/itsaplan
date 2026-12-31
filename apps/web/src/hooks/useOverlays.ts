import { useCallback, useState, type SetStateAction } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Issue } from '@/lib/api/endpoints/issues';
import type { NewIssueDefaults } from '@/utils/project';

// The side panel's issue is in the address (?issue=<id>, as on a shared document), so a
// reload keeps it open, a link shares it and the browser's back steps through it. Leaving
// the page drops it with the rest of the address.
const ISSUE_PARAM = 'issue';
// Beside it while the issue is in a centered dialog instead (&issueMode=dialog).
const MODE_PARAM = 'issueMode';

function issueIdOf(value: string | null): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
}

// The project-level overlays, grouped here so the Shell tracks one object instead of
// a flag each, and so the keyboard shortcut layer can ask whether any of them is open
// through `anyOpen`. Project settings are their own pages, not an overlay.
export function useOverlays() {
  const [showNewProject, setShowNewProject] = useState(false);
  const [showNewInitiative, setShowNewInitiative] = useState(false);
  const [showCommand, setShowCommand] = useState(false);
  // The new-issue modal's initial field values and what runs once the issue exists
  // (null = the modal is closed).
  const [newIssue, setNewIssue] = useState<{
    defaults: NewIssueDefaults;
    onCreated?: (created: Issue) => void;
  } | null>(null);
  // Which issue the detail panel shows (null = the panel is closed).
  const params = useSearchParams();
  const openIssueId = issueIdOf(params.get(ISSUE_PARAM));
  const issueInDialog = params.get(MODE_PARAM) === 'dialog';
  // Each change is a history entry; `replace` swaps the current one, for an address that
  // names an issue the panel does not show here. Without `dialog` another issue opens where
  // the current one is. It reads the address it changes, so it stays one function for the
  // views that memoize on it.
  const setOpenIssueId = useCallback(
    (
      next: SetStateAction<number | null>,
      { replace = false, dialog }: { replace?: boolean; dialog?: boolean } = {},
    ) => {
      const url = new URL(window.location.href);
      const current = issueIdOf(url.searchParams.get(ISSUE_PARAM));
      const id = typeof next === 'function' ? next(current) : next;
      if (id === current) return;
      if (id == null) url.searchParams.delete(ISSUE_PARAM);
      else url.searchParams.set(ISSUE_PARAM, String(id));
      if (id == null || dialog === false) url.searchParams.delete(MODE_PARAM);
      else if (dialog) url.searchParams.set(MODE_PARAM, 'dialog');
      if (replace) window.history.replaceState(null, '', url);
      else window.history.pushState(null, '', url);
    },
    [],
  );

  const anyOpen =
    showNewProject || showNewInitiative || showCommand || newIssue != null || openIssueId != null;

  return {
    showNewProject,
    setShowNewProject,
    showNewInitiative,
    setShowNewInitiative,
    showCommand,
    setShowCommand,
    newIssue,
    setNewIssue,
    openIssueId,
    issueInDialog,
    setOpenIssueId,
    anyOpen,
  };
}
