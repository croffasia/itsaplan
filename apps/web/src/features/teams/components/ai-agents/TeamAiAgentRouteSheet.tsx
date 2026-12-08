'use client';

import { useEffect } from 'react';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useAgentCan, useAgentSection } from '../../context/agentSection';
import type { useAgentRoute } from '../../hooks/useAgentRoute';
import { TeamAiAgentSheet } from './TeamAiAgentSheet';

// The agent sheet the URL names. An id that is not one of the team's agents, or `new`
// for a caller who may not create one, goes back to the list.
export function TeamAiAgentRouteSheet({
  route,
  newProjectId,
}: {
  route: ReturnType<typeof useAgentRoute>;
  newProjectId?: number;
}) {
  const { teamId } = useAgentSection();
  const can = useAgentCan();
  const agents = useAiAgentsQuery(teamId);
  const { target, createdId, close } = route;
  const id = typeof target === 'number' && createdId == null ? target : null;
  const agent = id == null ? null : (agents.data?.find((a) => a.id === id) ?? null);
  const unknown =
    (target === 'new' && !can('create')) || (id != null && agents.isSuccess && !agent);

  useEffect(() => {
    if (unknown) close();
  }, [unknown, close]);

  const open = createdId != null || (target === 'new' ? !unknown : agent != null);
  return (
    <TeamAiAgentSheet
      open={open}
      // A created agent stays on the sheet's create key, so the form is not remounted.
      agent={agent}
      newProjectId={newProjectId}
      onCreated={route.onCreated}
      onClose={route.close}
    />
  );
}
