import { useCallback, useState } from 'react';

// The header's place for a page's own breadcrumb: the element ShellHeaderCrumbs renders it into,
// and whether a page holds it, so the page's label shows only while none does.
export function useHeaderSlot() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [claims, setClaims] = useState(0);
  const claim = useCallback(() => {
    setClaims((n) => n + 1);
    return () => setClaims((n) => n - 1);
  }, []);
  return { slot, setSlot, claimed: claims > 0, claim };
}
