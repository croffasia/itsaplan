import { useTranslations } from 'next-intl';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarBoardsNav from '@/components/layout/SidebarBoardsNav';

// The home page's boards over several projects, in a group of their own below the
// favorites.
export default function SidebarHomeBoards() {
  const t = useTranslations('nav');
  const { sections } = useHomeNavSections();
  const boards = sections.find((section) => section.slug === 'boards');
  if (!boards) return null;

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('projects')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarBoardsNav section={boards} />
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
