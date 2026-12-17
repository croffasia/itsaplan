import {
  closestCenter,
  type Active,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useSession } from '@/lib/auth-client';
import { viewerCan } from '@/utils/permissions';
import { useHomeDocumentSpaces } from '../context/documentLinks';
import { movesDocumentAway } from '../utils/documentAccess';

// Where a page dragged under Home may land: in its own tree, in the same tree (shared or private)
// of other Docs, or on the row of other Docs, when it may leave its own and the user adds pages
// there. Other targets are left out of both the pointer and the arrow keys, so the nearest one
// never refuses the page.
export function useDocumentsWorkspaceTargets() {
  const spaces = useHomeDocumentSpaces();
  const userId = useSession().data?.user.id ?? null;

  const accessOf = (spaceKey: unknown) => spaces.find((space) => space.key === spaceKey)?.access;

  const reachableFrom = (active: Active | null) => {
    const from = active?.data.current;
    const access = accessOf(from?.spaceKey);
    const leaves =
      !!from &&
      !!access &&
      movesDocumentAway(
        { ownerUserId: from.ownerUserId, isPrivate: from.isPrivate },
        userId,
        access,
      );
    return ({ data }: DroppableContainer) => {
      const to = data.current;
      if (!from || !to) return true;
      const sameSpace = to.spaceKey === from.spaceKey;
      if (!sameSpace) {
        const targetAccess = accessOf(to.spaceKey);
        if (!leaves || !targetAccess || !viewerCan(targetAccess, 'documents', 'create')) {
          return false;
        }
      }
      const spaceRow = to.isPrivate === undefined;
      return spaceRow ? !sameSpace : to.privateTree === from.privateTree;
    };
  };

  const collisionDetection: CollisionDetection = (args) =>
    closestCenter({
      ...args,
      droppableContainers: args.droppableContainers.filter(reachableFrom(args.active)),
    });

  // sortableKeyboardCoordinates reads only these two methods of the droppable map.
  const coordinateGetter: KeyboardCoordinateGetter = (event, args) => {
    const all = args.context.droppableContainers;
    const reachable = reachableFrom(args.context.active);
    const droppableContainers = {
      get: (id: UniqueIdentifier) => all.get(id),
      getEnabled: () => all.getEnabled().filter(reachable),
    } as unknown as typeof all;
    return sortableKeyboardCoordinates(event, {
      ...args,
      context: { ...args.context, droppableContainers },
    });
  };

  return { collisionDetection, coordinateGetter };
}
