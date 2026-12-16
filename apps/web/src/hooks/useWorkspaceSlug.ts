import { useParams } from 'next/navigation';

// The slug of the workspace the page is in: every page of a workspace sits under it
// (app/[workspaceSlug]). Empty on the pages outside one (account, god mode), and outside the
// app router, where useParams() gives null.
export function useWorkspaceSlug(): string {
  return useParams<{ workspaceSlug?: string }>()?.workspaceSlug ?? '';
}
