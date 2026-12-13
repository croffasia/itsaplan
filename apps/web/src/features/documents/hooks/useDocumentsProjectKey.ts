import { useParams } from 'next/navigation';
import { useShellRoute } from '@/hooks/useShellRoute';

// The project of a Docs screen: the routed project, or under the workspace's Home the project
// named in the page's address.
export function useDocumentsProjectKey(): string {
  const routed = useShellRoute().projectKey;
  const { projectRef } = useParams<{ projectRef?: string }>();
  return routed ?? (projectRef ? decodeURIComponent(projectRef) : '');
}
