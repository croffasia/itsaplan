'use client';

import WorkspaceDiscordSection from '@/features/teams/components/workspace/WorkspaceDiscordSection';
import WorkspaceOwnerSection from '@/features/teams/components/workspace/WorkspaceOwnerSection';

export default function Page() {
  return <WorkspaceOwnerSection Section={WorkspaceDiscordSection} />;
}
