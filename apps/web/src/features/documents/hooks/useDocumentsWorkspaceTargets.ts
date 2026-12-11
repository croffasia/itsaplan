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
import { useHomeDocumentProjects } from '../context/documentLinks';
import { movesDocumentAway } from '../utils/documentAccess';

// Where a page dragged under Home may land: in its own tree, in the same tree (shared or private)
// of another project, or on the row of another project, when it may leave its own and the user
// adds pages there. Other targets are left out of both the pointer and the arrow keys, so the
// nearest one never refuses the page.
export function useDocumentsWorkspaceTargets() {
  const projects = useHomeDocumentProjects();
  const userId = useSession().data?.user.id ?? null;

  const accessOf = (projectId: unknown) =>
    projects.find(({ project }) => project.id === projectId)?.access;

  const reachableFrom = (active: Active | null) => {
    const from = active?.data.current;
    const access = accessOf(from?.projectId);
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
      const sameProject = to.projectId === from.projectId;
      if (!sameProject) {
        const targetAccess = accessOf(to.projectId);
        if (!leaves || !targetAccess || !viewerCan(targetAccess, 'documents', 'create')) {
          return false;
        }
      }
      const projectRow = to.isPrivate === undefined;
      return projectRow ? !sameProject : to.privateTree === from.privateTree;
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
