import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homeSectionPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarBoardsNav from '@/components/layout/SidebarBoardsNav';
import SidebarHomeNav from '@/components/layout/SidebarHomeNav';

// The home page's sidebar: Home with the places under it that cover the workspace's projects
// (the inboxes, and what an edition adds), then the boards in a group of their own.
export default function SidebarHomeSections() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { sections } = useHomeNavSections();
  const boards = sections.find((section) => section.slug === 'boards');

  return (
    <>
      <SidebarHomeNav>
        {sections
          .filter((section) => section !== boards)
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
      {boards && (
        <SidebarGroup>
          <SidebarGroupLabel>{t('projects')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarBoardsNav section={boards} />
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}
    </>
  );
}
