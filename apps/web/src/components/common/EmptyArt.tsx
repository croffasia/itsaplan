import type { ReactNode } from 'react';

// The picture of an empty state. Its icons are EmptyArtIcon, those the product shows in its menus
// and lists.
export default function EmptyArt({ children }: { children: ReactNode }) {
  return (
    <svg aria-hidden viewBox="0 0 192 88" className="w-48 max-w-full">
      {children}
    </svg>
  );
}
