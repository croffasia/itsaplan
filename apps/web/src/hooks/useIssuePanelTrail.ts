import { useState } from 'react';

type Trail = { shown: number | null; ids: number[]; next: number | null };

// The issues the side panel came through to reach the one it shows, so its back button
// returns along them. An issue opened from the panel adds the one it replaces; the
// browser's back to the last of them takes it off; any other change of the open issue
// starts a new trail. Every step is a history entry, so back is the browser's.
export function useIssuePanelTrail(openIssueId: number | null) {
  const [trail, setTrail] = useState<Trail>({ shown: openIssueId, ids: [], next: null });
  if (trail.shown !== openIssueId) {
    const { ids, next } = trail;
    let kept: number[] = [];
    if (openIssueId != null && openIssueId === next) kept = ids;
    else if (openIssueId != null && openIssueId === ids.at(-1)) kept = ids.slice(0, -1);
    setTrail({ shown: openIssueId, next: null, ids: kept });
  }

  return {
    // Called just before the panel opens `issueId` in place of the one it shows. A second
    // call for the same issue before it shows, as from a double click, adds nothing.
    leaving: (issueId: number) => {
      if (openIssueId == null) return;
      setTrail((t) =>
        t.next === issueId ? t : { ...t, ids: [...t.ids, openIssueId], next: issueId },
      );
    },
    back: trail.ids.length > 0 ? () => window.history.back() : null,
  };
}
