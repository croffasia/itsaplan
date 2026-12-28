import { useCurrentWorkspace } from './useCurrentWorkspace';

// What a chat is kept under: its project, or for the chat of Home, which has none, the current
// workspace, whose agents it is with. Project keys are upper case, so the two never collide.
export function useChatKey(projectKey: string | null): string {
  const workspaceId = useCurrentWorkspace()?.id ?? 0;
  return projectKey ?? `home:${workspaceId}`;
}
