'use client';

import WorkspaceTelegramSection from '@/features/teams/components/workspace/WorkspaceTelegramSection';
import WorkspaceOwnerSection from '@/features/teams/components/workspace/WorkspaceOwnerSection';

export default function Page() {
  return <WorkspaceOwnerSection Section={WorkspaceTelegramSection} />;
}
