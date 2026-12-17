'use client';

import type { ReactNode } from 'react';
import Shell from '@/components/layout/Shell';
import TeamAiAgentCreateSheet from '@/features/teams/components/ai-agents/TeamAiAgentCreateSheet';

// The Shell of a workspace's home and project pages, with the team's agent editor that creates
// an agent.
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
      createAgentSheet={(teamId, onClose) => (
        <TeamAiAgentCreateSheet teamId={teamId} onClose={onClose} />
      )}
    >
      {children}
    </Shell>
  );
}
