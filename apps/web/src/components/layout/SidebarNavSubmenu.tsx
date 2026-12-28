'use client';

import type { ReactElement } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { AnimatedIcon } from '@/lib/animatedIcon';
import { useSidebar } from '@/components/ui/sidebar';
import SidebarNavSubmenuCollapsible from '@/components/layout/SidebarNavSubmenuCollapsible';
import SidebarNavSubmenuMenu from '@/components/layout/SidebarNavSubmenuMenu';

export type SidebarNavSubmenuItem = {
  key: string;
  href: string;
  // A lucide icon, or a mark of its own such as an issue's state.
  icon: LucideIcon | ReactElement;
  label: string;
  active: boolean;
};

// A sidebar item holding a sub-list of links. Collapsed to icons there is no room
// for a sub-list, so it becomes a dropdown; the mobile sidebar is a sheet at full
// width, never icon-sized.
export default function SidebarNavSubmenu({
  icon,
  label,
  items,
}: {
  icon: AnimatedIcon;
  label: string;
  items: SidebarNavSubmenuItem[];
}) {
  const { state, isMobile } = useSidebar();

  if (state === 'collapsed' && !isMobile)
    return <SidebarNavSubmenuMenu icon={icon} label={label} items={items} />;

  return <SidebarNavSubmenuCollapsible icon={icon} label={label} items={items} />;
}
