import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { HOME_PROJECT_PLACES, useHomeNavSections } from '@/hooks/useHomeNavSections';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { homeSectionPath } from '@/utils/paths';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarBoardsNav from '@/components/layout/SidebarBoardsNav';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The home page's places over several projects, the boards, the initiatives, the Docs and the
// notes, in a group of their own below the favorites.
export default function SidebarHomeProjects() {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { sections } = useHomeNavSections();
  const places = sections.filter((section) => HOME_PROJECT_PLACES.includes(section.slug));
  if (places.length === 0) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('projects')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {places.map((section) => {
            if (section.slug === 'boards') {
              return <SidebarBoardsNav key={section.slug} section={section} />;
            }
            const href = homeSectionPath(ws, section.slug);
            return (
              <SidebarNavItem
                key={section.slug}
                href={href}
                icon={section.icon}
                label={section.label}
                active={pathname === href || pathname.startsWith(`${href}/`)}
                disabled={false}
              />
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
