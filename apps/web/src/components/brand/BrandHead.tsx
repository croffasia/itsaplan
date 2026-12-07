'use client';

import { useEffect } from 'react';
import { useBrand } from '@/cloud';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

// The links to the tab's icon the server put in the head, for a brand changed since the
// page loaded: Next adds them as it streams the metadata, after this component's first
// effect, so the head is watched. An icon of data is a browser extension's, left alone.
function appIcons(): HTMLLinkElement[] {
  return [...window.document.head.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')].filter(
    (link) => !link.href.startsWith('data:'),
  );
}

// The instance's name as the title of a tab no screen names, and its icon on the tab.
export default function BrandHead() {
  const brand = useBrand();
  useDocumentTitle(brand.name, 'base');

  useEffect(() => {
    const icon = brand.icon;
    if (!icon) return;
    const before = new Map<HTMLLinkElement, { href: string; type: string }>();
    const apply = () => {
      for (const link of appIcons()) {
        if (!before.has(link)) {
          before.set(link, { href: link.getAttribute('href') ?? '', type: link.type });
        }
        link.href = icon;
        // The app's icon is an SVG; a browser skips a link whose type is not what it serves.
        link.removeAttribute('type');
      }
    };
    apply();
    const observer = new window.MutationObserver(apply);
    observer.observe(window.document.head, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      before.forEach(({ href, type }, link) => {
        link.setAttribute('href', href);
        if (type) link.type = type;
      });
    };
  }, [brand.icon]);

  return null;
}
