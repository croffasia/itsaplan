import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeDocumentsPath } from '@/utils/paths';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarBoardsNav from '@/components/layout/SidebarBoardsNav';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The home page's places over several projects, the boards and the Docs, in a group of their
// own below the favorites.
export default function SidebarHomeProjects() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const docsHref = homeDocumentsPath(useWorkspaceSlug());
  const { sections } = useHomeNavSections();
  const boards = sections.find((section) => section.slug === 'boards');
  const docs = sections.find((section) => section.slug === 'docs');
  if (!boards && !docs) return null;

  return (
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
  );
}
