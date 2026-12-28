'use client';

import { Direction } from 'radix-ui';

// Which edge the sidebar sits on: the side the reader starts from. shadcn's
// `Sidebar` defaults to `left` and positions itself with physical offsets, so the
// direction is resolved here and passed in as a prop rather than edited into the
// generated component.
export function useSidebarSide(): 'left' | 'right' {
  return Direction.useDirection() === 'rtl' ? 'right' : 'left';
}

// The side a tooltip or a menu of the sidebar opens to: away from the edge it sits on.
export function useSidebarFlyoutSide(): 'left' | 'right' {
  return useSidebarSide() === 'left' ? 'right' : 'left';
}
