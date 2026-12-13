import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { HomeSection } from '@/utils/homeSections';
import { useBoardsQuery } from '@/services/boards.service';
import { boardPath, boardsPath } from '@/utils/paths';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { viewIcon } from '@/utils/viewIcons';
import SidebarNavItem from '@/components/layout/SidebarNavItem';
import SidebarNavSubmenu from '@/components/layout/SidebarNavSubmenu';

// Home › Boards in the sidebar. With pinned boards of the workspace it becomes a sub-list:
// all boards plus one entry per pinned board, like the favorite views of a project.
export default function SidebarBoardsNav({ section }: { section: HomeSection }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id;
  const pinned =
    useBoardsQuery().data?.filter((b) => b.favorite && b.workspaceId === workspaceId) ?? [];
  const all = boardsPath(ws);
  const onBoards = pathname === all || pathname.startsWith(`${all}/`);

  if (!pinned.length)
    return (
      <SidebarNavItem
        href={all}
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
          href: all,
          icon: section.icon,
          label: t('allBoards'),
          active: onBoards && !pinned.some((b) => pathname === boardPath(ws, b.id)),
        },
        ...pinned.map((b) => ({
          key: String(b.id),
          href: boardPath(ws, b.id),
          icon: viewIcon(b.icon),
          label: b.name,
          active: pathname === boardPath(ws, b.id),
        })),
      ]}
    />
  );
}
