'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useShell } from '@/context/shellContext';

// A page's own breadcrumb in the header, in place of the page's label while the page shows it:
// for what the route alone does not name, as a page that opens an item over a list.
export default function ShellHeaderCrumbs({ children }: { children: ReactNode }) {
  const { header } = useShell();
  const { claim } = header;
  useEffect(() => claim(), [claim]);
  return header.slot ? createPortal(children, header.slot) : null;
}
