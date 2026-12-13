import { usePathname } from 'next/navigation';
import type { HomeSection } from '@/utils/homeSections';
import { homeSectionPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SidebarBoardsNav from '@/components/layout/SidebarBoardsNav';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// A place of the menu under Home, active on its page and the pages below it. The boards open to
// the boards of the workspace's projects.
export default function SidebarHomeItem({ section }: { section: HomeSection }) {
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  if (section.slug === 'boards') return <SidebarBoardsNav section={section} />;
  const href = homeSectionPath(ws, section.slug);
  return (
    <SidebarNavItem
      href={href}
      icon={section.icon}
      label={section.label}
      active={pathname === href || pathname.startsWith(`${href}/`)}
      disabled={false}
      badge={section.badge}
    />
  );
}
