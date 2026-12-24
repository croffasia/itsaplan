'use client';

import type { ReactNode } from 'react';
import Shell from '@/components/layout/Shell';
import TeamAiAgentShellSheet from '@/features/teams/components/ai-agents/TeamAiAgentShellSheet';

// The Shell of a workspace's home and project pages, with the team's agent editor.
export default function WorkspaceShell({
  defaultSidebarOpen,
  children,
}: {
  defaultSidebarOpen: boolean;
  children: ReactNode;
}) {
  return (
    <Shell
      defaultSidebarOpen={defaultSidebarOpen}
      agentSheet={({ teamId, agentId }, onClose) => (
        <TeamAiAgentShellSheet teamId={teamId} agentId={agentId} onClose={onClose} />
      )}
    >
      {children}
    </Shell>
  );
}
