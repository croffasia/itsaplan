import { useEffect } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { rememberReturnPath } from '@/utils/returnPath';

// Stores the page a shell shows, so a page outside the shell can return to it.
export function useRememberReturnPath() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    rememberReturnPath(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search]);
}
