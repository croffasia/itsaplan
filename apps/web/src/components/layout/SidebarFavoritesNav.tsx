import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { StarIcon } from '@animateicons/react/lucide/star-icon';
import { Target } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSyncSubscribe } from '@/context/syncContext';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useWorkspaceProjectIds } from '@/hooks/useWorkspaceProjectIds';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useBoardsQuery, useSetBoardFavorite } from '@/services/boards.service';
import {
  useSetInitiativeFavorite,
  useWorkspaceFavoriteInitiativesQuery,
} from '@/services/initiatives.service';
import { useFavoriteIssuesQuery } from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import { boardPath, initiativeLink, isPathWithin, issuePath } from '@/utils/paths';
import { revScope } from '@/utils/revScopes';
import { viewIcon } from '@/utils/viewIcons';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  useSidebar,
} from '@/components/ui/sidebar';
import StateIcon from '@/components/common/StateIcon';
import SidebarFavoriteIssues from '@/components/layout/SidebarFavoriteIssues';
import SidebarFavoriteLink from '@/components/layout/SidebarFavoriteLink';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import SidebarNavSubmenuMenu from '@/components/layout/SidebarNavSubmenuMenu';

// The Favorites group of the Home panel: the pinned boards, the favorite initiatives and the
// favorite issues of the workspace the page is in. Folded to icons, they are one star that opens
// them in a menu.
export default function SidebarFavoritesNav() {
  const t = useTranslations('nav.favorites');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const { open, toggle } = usePersistedOpen('sidebar-favorites-open');
  const favorites = useFavoriteIssuesQuery().data;
  const workspaceProjectIds = useWorkspaceProjectIds(ws);
  const issues = favorites?.filter((issue) => workspaceProjectIds?.includes(issue.projectId)) ?? [];
  const boards =
    useBoardsQuery().data?.filter((b) => b.favorite && b.workspaceId === workspaceId) ?? [];
  const initiatives = useWorkspaceFavoriteInitiativesQuery(workspaceId).data ?? [];
  const setBoardFavorite = useSetBoardFavorite();
  const setInitiativeFavorite = useSetInitiativeFavorite();
  const { state, isMobile } = useSidebar();

  // A teammate renaming, moving or closing a favorite issue shows here: the list is refetched when
  // the board of a project it holds changes. One list holds the favorites of every workspace, so
  // the boards of all of them are watched, and another workspace opens up to date.
  const subscribe = useSyncSubscribe();
  const projectIds = [...new Set((favorites ?? []).map((issue) => issue.projectId))]
    .sort((a, b) => a - b)
    .join();
  useEffect(() => {
    if (!projectIds) return;
    const stops = projectIds
      .split(',')
      .map((id) => subscribe({ scope: revScope.board(Number(id)), targets: [qk.favoriteIssues] }));
    return () => stops.forEach((stop) => stop());
  }, [projectIds, subscribe]);

  if (!issues.length && !boards.length && !initiatives.length) return null;
  const isOn = (href: string) => isPathWithin(pathname, href);
  const links = [
    ...boards.map((board) => ({
      key: `board-${board.id}`,
      href: boardPath(ws, board.id),
      icon: viewIcon(board.icon),
      label: board.name,
      onRemove: () => setBoardFavorite.mutate({ id: board.id, favorite: false }),
    })),
    ...initiatives.map((initiative) => ({
      key: `initiative-${initiative.id}`,
      href: initiativeLink(ws, initiative.id, null),
      icon: Target,
      label: initiative.title,
      onRemove: () => setInitiativeFavorite.mutate({ id: initiative.id, favorite: false }),
    })),
  ].map((link) => ({ ...link, active: isOn(link.href) }));

  if (state === 'collapsed' && !isMobile) {
    const items = [
      ...links,
      ...issues.map((issue) => {
        const href = issuePath(ws, issue.projectRef, issue.sequenceNumber);
        return {
          key: `issue-${issue.id}`,
          href,
          icon: <StateIcon stateType={issue.column.stateType} color={issue.column.color} />,
          label: issue.title,
          active: isOn(href),
        };
      }),
    ];
    return (
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            <SidebarNavSubmenuMenu icon={StarIcon} label={t('title')} items={items} />
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  return (
    <SidebarFoldingGroup label={t('title')} open={open} onOpenChange={toggle}>
      {links.map(({ key, ...link }) => (
        <SidebarFavoriteLink key={key} {...link} />
      ))}
      <SidebarFavoriteIssues issues={issues} />
    </SidebarFoldingGroup>
  );
}
