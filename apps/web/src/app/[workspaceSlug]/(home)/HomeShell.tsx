'use client';

import type { ReactNode } from 'react';
import Shell from '@/components/layout/Shell';
import TeamAiAgentCreateSheet from '@/features/teams/components/ai-agents/TeamAiAgentCreateSheet';

// The home page's Shell, with the team's agent editor that the page and its agents panel
// open to create an agent.
export default function HomeShell({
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
