import { useTranslations } from 'next-intl';
import { useAgentCreateTeams } from '@/hooks/useAgentCreateTeams';
import AgentCreateFirst from './AgentCreateFirst';
import AgentsEmpty from './AgentsEmpty';

// The agents of a project that has none. Whoever may creates the first, and learns where an agent
// of the team is attached; anyone else is told who adds one.
export default function ProjectAgentsEmpty({ teamId }: { teamId: number }) {
  const t = useTranslations('settings.agents');
  const canCreate = useAgentCreateTeams().some((team) => team.id === teamId);
  return (
    <AgentsEmpty>
      <AgentCreateFirst teamId={teamId} />
      {canCreate && <p className="text-muted-foreground">{t('emptyHint')}</p>}
    </AgentsEmpty>
  );
}
