import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ChevronRight, Star } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSyncSubscribe } from '@/context/syncContext';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useWorkspaceProjectIds } from '@/hooks/useWorkspaceProjectIds';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { FavoriteIssue } from '@/lib/api/endpoints/issues';
import { useDndSensors } from '@/lib/dnd';
import {
  useFavoriteIssuesQuery,
  useReorderFavoriteIssues,
  useSetIssueFavorite,
} from '@/services/issues.service';
import { qk } from '@/services/queryKeys';
import { issuePath } from '@/utils/paths';
import { revScope } from '@/utils/revScopes';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  useSidebar,
} from '@/components/ui/sidebar';
import SidebarFavoriteRow from '@/components/layout/SidebarFavoriteRow';
import SidebarNavSubmenuMenu from '@/components/layout/SidebarNavSubmenuMenu';

// The Favorites group under the workspace's Home: the issues the user added to their
// favorites from the workspace's projects, in their own order. Collapsed to icons, the
// sidebar has no room for the list, so it becomes one dropdown, as SidebarNavSubmenu does.
export default function SidebarFavoritesNav() {
  const t = useTranslations('nav.favorites');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const { state, isMobile } = useSidebar();
  const isPhone = useIsPhone();
  const sensors = useDndSensors();
  const { open, toggle } = usePersistedOpen('sidebar-favorites-open');
  const favorites = useFavoriteIssuesQuery().data;
  const workspaceProjectIds = useWorkspaceProjectIds(ws);
  // Like the pinned boards, only the favorites of the workspace the page is in.
  const issues = favorites?.filter((issue) => workspaceProjectIds?.includes(issue.projectId)) ?? [];
  const reorder = useReorderFavoriteIssues();
  const setFavorite = useSetIssueFavorite();
  const pathOf = (issue: FavoriteIssue) => issuePath(ws, issue.projectRef, issue.sequenceNumber);

  // A teammate renaming, moving or closing a favorite shows here: the list is refetched when
  // the board of a project it holds changes. One list holds the favorites of every workspace,
  // so the boards of all of them are watched, and another workspace opens up to date.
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

  if (issues.length === 0) return null;

  if (state === 'collapsed' && !isMobile)
    return (
      <SidebarGroup>
        <SidebarMenu>
          <SidebarNavSubmenuMenu
            icon={Star}
            label={t('title')}
            items={issues.map((issue) => ({
              key: String(issue.id),
              href: pathOf(issue),
              icon: Star,
              label: issue.title,
              active: pathname === pathOf(issue),
            }))}
          />
        </SidebarMenu>
      </SidebarGroup>
    );

  const ids = issues.map((issue) => issue.id);
  const move = (from: number, to: number) => reorder.mutate(arrayMove(ids, from, to));

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from !== -1 && to !== -1 && from !== to) move(from, to);
  }

  return (
    <Collapsible open={open} onOpenChange={toggle} className="group/collapsible">
      <SidebarGroup>
        <SidebarGroupLabel
          asChild
          className="hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
        >
          <CollapsibleTrigger>
            {t('title')}
            <ChevronRight className="ms-auto transition-transform group-data-[state=open]/collapsible:rotate-90" />
          </CollapsibleTrigger>
        </SidebarGroupLabel>
        <CollapsibleContent>
          <SidebarGroupContent>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <SidebarMenu>
                  {issues.map((issue, index) => (
                    <SidebarFavoriteRow
                      key={issue.id}
                      issue={issue}
                      href={pathOf(issue)}
                      active={pathname === pathOf(issue)}
                      draggable={!isPhone}
                      onMoveUp={index > 0 ? () => move(index, index - 1) : null}
                      onMoveDown={index < ids.length - 1 ? () => move(index, index + 1) : null}
                      onRemove={() => setFavorite.mutate({ id: issue.id, favorite: false })}
                    />
                  ))}
                </SidebarMenu>
              </SortableContext>
            </DndContext>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  );
}
