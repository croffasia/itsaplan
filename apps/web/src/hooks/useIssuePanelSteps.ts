import { useEffect, useRef, type RefObject } from 'react';
import { isTypingTarget } from '@/utils/hotkeys';
import { useHotkeyMatch } from '@/context/useHotkeys';

// An open dialog other than the one that shows the issue itself.
const OTHER_DIALOG = '[role="dialog"][data-state="open"]:not(:has([data-issue-detail]))';

// While the issue side panel or dialog is open, its hotkeys open the next and previous
// issue of the layout behind it, in the order the layout shows them. Not while the person
// types or a menu or another dialog is open.
export function useIssuePanelSteps(
  order: RefObject<readonly number[]>,
  openIssueId: number | null,
  open: (issueId: number) => void,
) {
  const matches = useHotkeyMatch();
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(() => {
    if (openIssueId == null) return;
    function onKeyDown(e: KeyboardEvent) {
      let step = 0;
      if (matches(e, 'issue.next')) step = 1;
      else if (matches(e, 'issue.prev')) step = -1;
      if (step === 0 || e.defaultPrevented || isTypingTarget(e.target)) return;
      if (document.querySelector('[data-radix-popper-content-wrapper]')) return;
      if (document.querySelector(OTHER_DIALOG)) return;
      // A grouping by labels or people lists an issue once in each of its groups.
      const ids = [...new Set(order.current)];
      const at = ids.indexOf(openIssueId!);
      const next = at === -1 ? undefined : ids[at + step];
      if (next === undefined) return;
      e.preventDefault();
      openRef.current(next);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, openIssueId, matches]);
}
