// What waits for the person in a workspace beside its inbox and the requests of its agents, by the
// workspace's slug, null to ask nothing: the workspace menu adds it to the workspace's count. A
// self-hosted instance has nothing of the kind; the hosted build and Pro count their own.
export default function useWorkspaceWaiting(_slug: string | null): number {
  return 0;
}
