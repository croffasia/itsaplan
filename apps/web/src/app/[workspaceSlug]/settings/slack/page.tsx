'use client';

import WorkspaceSlackSection from '@/features/teams/components/workspace/WorkspaceSlackSection';
import WorkspaceOwnerSection from '@/features/teams/components/workspace/WorkspaceOwnerSection';

export default function Page() {
  return <WorkspaceOwnerSection Section={WorkspaceSlackSection} />;
}
