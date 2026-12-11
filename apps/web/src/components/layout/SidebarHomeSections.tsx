import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homeDocumentsPath, homeSectionPath } from '@/utils/paths';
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
// (the inboxes, and what an edition adds), then the boards and the Docs in a group of their own.
export default function SidebarHomeSections() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { sections } = useHomeNavSections();
  const boards = sections.find((section) => section.slug === 'boards');
  const docs = sections.find((section) => section.slug === 'docs');
  const docsHref = homeDocumentsPath(ws);

  return (
    <>
      <SidebarHomeNav>
        {sections
          .filter((section) => section !== boards && section !== docs)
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
      {(boards || docs) && (
        <SidebarGroup>
          <SidebarGroupLabel>{t('projects')}</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {boards && <SidebarBoardsNav section={boards} />}
              {docs && (
                <SidebarNavItem
                  href={docsHref}
                  icon={docs.icon}
                  label={docs.label}
                  active={pathname === docsHref || pathname.startsWith(`${docsHref}/`)}
                  disabled={false}
                />
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}
    </>
  );
}
