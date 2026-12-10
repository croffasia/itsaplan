import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { HomeSection } from '@/utils/homeSections';
import { useBoardsQuery } from '@/services/boards.service';
import { boardPath, boardsPath } from '@/utils/paths';
import { viewIcon } from '@/utils/viewIcons';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';

// Home › Boards in the sidebar. With pinned boards it becomes a sub-list: all boards plus
// one entry per pinned board, like the favorite views of a project.
export default function SidebarBoardsNav({ section }: { section: HomeSection }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const pinned = useBoardsQuery().data?.filter((b) => b.favorite) ?? [];
  const onBoards = pathname === boardsPath || pathname.startsWith(`${boardsPath}/`);

  if (!pinned.length)
    return (
      <SidebarNavItem
        href={boardsPath}
        icon={section.icon}
        label={section.label}
        active={onBoards}
        disabled={false}
      />
    );

  return (
    <SidebarNavSubmenu
      icon={section.icon}
      label={section.label}
      items={[
        {
          key: 'all',
          href: boardsPath,
          icon: section.icon,
          label: t('allBoards'),
          active: onBoards && !pinned.some((b) => pathname === boardPath(b.id)),
        },
        ...pinned.map((b) => ({
          key: String(b.id),
          href: boardPath(b.id),
          icon: viewIcon(b.icon),
          label: b.name,
          active: pathname === boardPath(b.id),
        })),
      ]}
    />
  );
}
