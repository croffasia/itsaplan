import { usePathname } from 'next/navigation';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { workspacePath } from '@/utils/paths';
import { activeNavItem } from '@/components/common/page/SectionNav';
import { useWorkspaceSettingsSections } from './useWorkspaceSettingsSections';

// The workspace's sections with their paths, and the one the path is in. The workspace's
// own path counts as its first section, which WorkspaceFirstSection opens.
export function useWorkspaceSectionLinks(workspace: WorkspaceSummary) {
  const pathname = usePathname();
  const sections = useWorkspaceSettingsSections(workspace).map((section) => ({
    ...section,
    href: workspacePath(workspace.slug, section.id),
  }));
  const active =
    activeNavItem(sections, pathname) ??
    (pathname === workspacePath(workspace.slug) ? sections[0] : undefined);
  return { sections, active };
}
