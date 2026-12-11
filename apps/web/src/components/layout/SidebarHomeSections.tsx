import { usePathname } from 'next/navigation';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homeSectionPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarHomeNav from '@/components/layout/SidebarHomeNav';

// The home page's Home with the places under it that cover the workspace's projects: the
// inboxes, and what an edition adds. The boards and the Docs follow the favorites in a group of
// their own (SidebarHomeProjects).
export default function SidebarHomeSections() {
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { sections } = useHomeNavSections();

  return (
    <SidebarHomeNav>
      {sections
        .filter((section) => section.slug !== 'boards' && section.slug !== 'docs')
        .map(({ slug, label, icon, badge }) => {
          const href = homeSectionPath(ws, slug);
          return (
            <SidebarNavItem
              key={slug}
              href={href}
              icon={icon}
              label={label}
              active={pathname === href}
              disabled={false}
              badge={badge}
            />
          );
        })}
    </SidebarHomeNav>
  );
}
