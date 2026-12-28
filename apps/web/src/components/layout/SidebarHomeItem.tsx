import { usePathname } from 'next/navigation';
import type { HomeSection } from '@/utils/homeSections';
import { homeSectionPath, isPathWithin } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// A place of the workspace's menu in a panel, active on its page and the pages below it.
export default function SidebarHomeItem({ section }: { section: HomeSection }) {
  const pathname = usePathname();
  const href = homeSectionPath(useWorkspaceSlug(), section.slug);
  return (
    <SidebarNavItem
      href={href}
      icon={section.icon}
      label={section.label}
      active={isPathWithin(pathname, href)}
      badge={section.badge}
    />
  );
}
