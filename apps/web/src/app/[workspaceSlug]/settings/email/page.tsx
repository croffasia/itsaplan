'use client';

import WorkspaceEmailSection from '@/features/teams/components/workspace/WorkspaceEmailSection';
import WorkspaceOwnerSection from '@/features/teams/components/workspace/WorkspaceOwnerSection';

export default function Page() {
  return <WorkspaceOwnerSection Section={WorkspaceEmailSection} />;
}
