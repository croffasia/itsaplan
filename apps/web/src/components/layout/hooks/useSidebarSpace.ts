import { useCallback, useState } from 'react';
import { usePathname } from 'next/navigation';

// The space whose panel the sidebar shows: the one picked on the rail, until the page changes,
// then the page's own. Null is no panel: a page without one, or one hidden on the rail.
export function useSidebarSpace(routeSpace: string | null) {
  const pathname = usePathname();
  const [picked, setPicked] = useState<{ space: string | null; pathname: string } | null>(null);
  // Dropped on the next page, or a return to the page it was made on would bring it back.
  if (picked && picked.pathname !== pathname) setPicked(null);
  const space = picked?.pathname === pathname ? picked.space : routeSpace;
  const pick = useCallback(
    (next: string | null) => setPicked({ space: next, pathname }),
    [pathname],
  );
  return [space, pick] as const;
}
