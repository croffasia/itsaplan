import { useDialogPlace } from '@/context/dialogPlace';
import { projectPlace, type DialogPlace } from '@/utils/dialogPlace';
import { useHomeDocumentSpaces } from '../context/documentLinks';
import type { WorkspaceDocumentsSpace } from './useDocumentsOfWorkspace';

// What a dialog about Docs of one space names. The workspace's own Docs belong to no team.
export function documentSpacePlace(space: WorkspaceDocumentsSpace): DialogPlace | null {
  if (space.project) return projectPlace(space.project);
  return space.kind === 'team' ? { team: { name: space.name, image: space.image } } : null;
}

// The place of the space `spaceKey` under Home, where the page does not name it.
export function useDocumentPlace(spaceKey: string): DialogPlace | null {
  const page = useDialogPlace();
  const space = useHomeDocumentSpaces().find((one) => one.key === spaceKey);
  return space ? documentSpacePlace(space) : page;
}
