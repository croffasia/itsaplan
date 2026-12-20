import { useSession } from '@/lib/auth-client';
import { usePersistedOpen } from '@/hooks/usePersistedOpen';
import { useSidebar } from '@/components/ui/sidebar';

// Whether a group of a project's or Home's panel is open: kept per user in this browser, the same
// in every project. A sidebar folded to icons shows every group, since it hides the labels that
// open them.
export function useProjectGroupOpen(id: string) {
  const { data: session } = useSession();
  const { open, toggle } = usePersistedOpen(
    `sidebar-project-group:${session?.user.id ?? 'anonymous'}:${id}`,
  );
  const { state, isMobile } = useSidebar();
  return { open: open || (state === 'collapsed' && !isMobile), onOpenChange: toggle };
}
