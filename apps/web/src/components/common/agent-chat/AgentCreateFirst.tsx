import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useAgentAccessQuery } from '@/services/aiAgents.service';
import AgentCreateButton from './AgentCreateButton';

// The action of an empty state that needs an agent first: it creates one, under `hint`, or says who
// adds agents. `teamId` is the team of the project the page belongs to; without it the team is
// picked.
export default function AgentCreateFirst({ hint, teamId }: { hint?: string; teamId?: number }) {
  const t = useTranslations('teams.agents');
  const { onCreateAgent } = useShell();
  const access = useAgentAccessQuery().data;
  const { teams: workspaceTeams } = useHomeProjects();
  const teams = useAgentCreateTeams().filter((team) => teamId == null || team.id === teamId);
  // Without a team there is nobody to ask for an agent.
  if (!access || !workspaceTeams?.length) return null;
  if (!onCreateAgent || teams.length === 0)
    return <p className="text-muted-foreground">{t('emptyAsk')}</p>;
  return (
    <>
      {hint && <p className="text-muted-foreground">{hint}</p>}
      <AgentCreateButton teams={teams} onCreate={onCreateAgent} align="center" />
    </>
  );
}
