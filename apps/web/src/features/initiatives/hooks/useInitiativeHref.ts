import { useShell } from '@/context/shellContext';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { initiativeLink, type InitiativeTab } from '@/utils/paths';

// Where a listed initiative opens: in the Shell's project, or under Home (`home`).
export function useInitiativeHref(home: boolean) {
  const ws = useWorkspaceSlug();
  const { project } = useShell();
  const projectRef = home ? null : (project?.project.ref ?? null);
  return (initiativeId: number, tab: InitiativeTab = 'overview') =>
    initiativeLink(ws, initiativeId, projectRef, tab);
}
