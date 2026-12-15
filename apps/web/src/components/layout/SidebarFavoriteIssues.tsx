import { usePathname } from 'next/navigation';
import { DndContext, closestCenter, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import type { FavoriteIssue } from '@/lib/api/endpoints/issues';
import { useDndSensors } from '@/lib/dnd';
import { useReorderFavoriteIssues, useSetIssueFavorite } from '@/services/issues.service';
import { issuePath } from '@/utils/paths';
import SidebarFavoriteRow from '@/components/layout/SidebarFavoriteRow';

// The favorite issues of the Favorites group, in the user's own order: dragged, or moved up and
// down from a row's menu.
export default function SidebarFavoriteIssues({ issues }: { issues: FavoriteIssue[] }) {
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const isPhone = useIsPhone();
  const sensors = useDndSensors();
  const reorder = useReorderFavoriteIssues();
  const setFavorite = useSetIssueFavorite();
  const pathOf = (issue: FavoriteIssue) => issuePath(ws, issue.projectRef, issue.sequenceNumber);
  const ids = issues.map((issue) => issue.id);
  const move = (from: number, to: number) => reorder.mutate(arrayMove(ids, from, to));

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over) return;
    const from = ids.indexOf(Number(active.id));
    const to = ids.indexOf(Number(over.id));
    if (from !== -1 && to !== -1 && from !== to) move(from, to);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      // The rows sit in the group's list, where the screen reader nodes it adds after mount
      // would be <div>s among the <li>s.
      accessibility={{ container: typeof document === 'undefined' ? undefined : document.body }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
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
      </SortableContext>
    </DndContext>
  );
}
