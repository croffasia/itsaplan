'use client';

import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useWorkspaceSectionLinks } from '../../hooks/useWorkspaceSectionLinks';
import TeamsPageCrumbs from '../TeamsPageCrumbs';

export default function WorkspaceCrumbs({ workspace }: { workspace: WorkspaceSummary }) {
  const { active } = useWorkspaceSectionLinks(workspace);
  return <TeamsPageCrumbs place={workspace.name} section={active?.label} />;
}
