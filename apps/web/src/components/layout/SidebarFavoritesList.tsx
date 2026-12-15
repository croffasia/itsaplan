import { useState } from 'react';
import {
  DndContext,
  closestCenter,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  type SortingStrategy,
} from '@dnd-kit/sortable';
import { useIsPhone } from '@/hooks/useIsPhone';
import { usePersistedSet } from '@/hooks/usePersistedSet';
import type { FavoriteEntry } from '@/lib/api/endpoints/favorites';
import { useDndSensors } from '@/lib/dnd';
import { useArrangeFavorites, useRemoveFavorite } from '@/services/favorites.service';
import { favoriteRows, moveFavoriteTo, moveWithin, placeFavorite } from '@/utils/favorites';
import SidebarFavoriteFolder from '@/components/layout/SidebarFavoriteFolder';
import SidebarFavoriteRow from '@/components/layout/SidebarFavoriteRow';

// The favorites and folders in the user's order, one row each. A favorite dropped on a folder
// goes into it; dropped on another favorite it takes that one's place, in a folder or out of one.
// A folder moves among the rows at the top. The rows' menus do the same from the keyboard.
export default function SidebarFavoritesList({
  entries,
  renaming,
  onRename,
  onNavigate,
}: {
  entries: FavoriteEntry[];
  renaming: number | null;
  onRename: (folderId: number | null) => void;
  onNavigate: () => void;
}) {
  const sensors = useDndSensors();
  const isPhone = useIsPhone();
  const arrange = useArrangeFavorites();
  const remove = useRemoveFavorite();
  const closed = usePersistedSet('favorites-closed-folders');
  const [dragged, setDragged] = useState<UniqueIdentifier | null>(null);
  const [receiving, setReceiving] = useState<number | null>(null);
  // A dragged folder is folded, so it moves as one row.
  const rows = favoriteRows(
    entries,
    (id) => closed.values.has(String(id)) || dragged === `folder:${id}`,
  );
  const rowOf = (id: UniqueIdentifier) => rows.find((row) => row.sortId === id);
  const folders = entries.flatMap((e) => (e.type === 'folder' ? [{ id: e.id, name: e.name }] : []));
  const move = (folderId: number | null, from: number, to: number) =>
    arrange.mutate(moveWithin(entries, folderId, from, to));

  const collision: CollisionDetection = (args) => {
    if (rowOf(args.active.id)?.kind !== 'folder') return closestCenter(args);
    const top = args.droppableContainers.filter((one) => rowOf(one.id)?.folderId === null);
    return closestCenter({ ...args, droppableContainers: top });
  };
  // Over a folder a favorite goes into it, so no row makes room. A folder moved down onto an
  // open one lands after what that one holds.
  const strategy: SortingStrategy = (args) => {
    if (receiving !== null) return null;
    const over = rows[args.overIndex];
    if (rows[args.activeIndex]?.kind !== 'folder' || over?.kind !== 'folder') {
      return verticalListSortingStrategy(args);
    }
    const last = args.overIndex > args.activeIndex ? args.overIndex + over.shown : args.overIndex;
    return verticalListSortingStrategy({ ...args, overIndex: last });
  };

  function handleDragOver({ active, over }: DragOverEvent) {
    const target = over ? rowOf(over.id) : undefined;
    const into = rowOf(active.id)?.kind === 'favorite' && target?.kind === 'folder';
    setReceiving(into ? target.id : null);
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setDragged(null);
    setReceiving(null);
    const source = rowOf(active.id);
    const target = over ? rowOf(over.id) : undefined;
    if (!source || !target || source === target) return;
    if (source.kind === 'folder') {
      move(null, source.index, target.index);
    } else if (target.kind === 'folder') {
      if (source.folderId !== target.id) {
        arrange.mutate(moveFavoriteTo(entries, source.id, target.id));
      }
    } else {
      const after = rows.indexOf(source) < rows.indexOf(target);
      arrange.mutate(placeFavorite(entries, source.id, target.id, after));
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) => setDragged(active.id)}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setDragged(null);
        setReceiving(null);
      }}
    >
      <SortableContext items={rows.map((row) => row.sortId)} strategy={strategy}>
        {rows.map((row) => {
          const { index, siblings, folderId } = row;
          const onMoveUp = index > 0 ? () => move(folderId, index, index - 1) : null;
          const onMoveDown = index < siblings - 1 ? () => move(folderId, index, index + 1) : null;
          if (row.kind === 'folder') {
            return (
              <SidebarFavoriteFolder
                key={row.sortId}
                sortId={row.sortId}
                folder={row.folder}
                open={!closed.values.has(String(row.id))}
                onToggle={() => closed.toggle(String(row.id))}
                receiving={receiving === row.id}
                draggable={!isPhone}
                renaming={renaming === row.id}
                onRename={() => onRename(row.id)}
                onRenamed={() => onRename(null)}
                onMoveUp={onMoveUp}
                onMoveDown={onMoveDown}
              />
            );
          }
          return (
            <SidebarFavoriteRow
              key={row.sortId}
              sortId={row.sortId}
              item={row.item}
              nested={folderId !== null}
              draggable={!isPhone}
              folders={folders.filter((folder) => folder.id !== folderId)}
              onNavigate={onNavigate}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              onMoveTo={(target) => arrange.mutate(moveFavoriteTo(entries, row.id, target))}
              onRemove={() => remove.mutate({ favoriteId: row.id, target: row.item.target })}
            />
          );
        })}
      </SortableContext>
    </DndContext>
  );
}
