import { useIsMutating } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';
import type { AiAgent } from '@/lib/api/endpoints/agents';
import {
  teamProjectDefaultsMutationKey,
  useTeam,
  useTeamProjectDefaultsQuery,
  useUpdateTeamProjectDefaults,
} from '@/services/teams.service';

// The agents of the team that join each new project of it, and, for whoever runs the team, the
// switch that changes one of them. `pending` covers a write from any row of the team.
export function useAgentNewProjects(teamId: number) {
  const t = useTranslations('teams.agents');
  const team = useTeam(teamId);
  const { data: defaults } = useTeamProjectDefaultsQuery(teamId);
  const update = useUpdateTeamProjectDefaults(teamId);
  const pending = useIsMutating({ mutationKey: teamProjectDefaultsMutationKey(teamId) }) > 0;
  const ids = defaults?.defaultAgentIds ?? [];
  const canEdit = team != null && team.role !== 'member';

  // The switch of one agent, or undefined for someone who may not change it.
  const switchOf = (agent: AiAgent) =>
    canEdit && defaults
      ? (on: boolean) =>
          update.mutate(
            { agentId: agent.id, on },
            {
              onSuccess: () =>
                toast.success(
                  t(on ? 'joinsNewProjectsSaved' : 'skipsNewProjectsSaved', { agent: agent.name }),
                ),
            },
          )
      : undefined;

  return { ids, canEdit, pending, switchOf };
}
