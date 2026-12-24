import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useAiAgentsQuery } from '@/services/aiAgents.service';
import { useTeamQuery } from '@/services/teams.service';
import { teamSectionPath } from '@/utils/paths';

// The way to the first agent of a team, on its page of runs. A team that has one shows nothing.
export default function TeamRunsFirstAgent({ teamId }: { teamId: number }) {
  const t = useTranslations('teams.agents');
  const tChat = useTranslations('aiChat');
  const ws = useWorkspaceSlug();
  const { data: team } = useTeamQuery(teamId);
  const permissions = team?.permissions.ai_agents;
  const agents = useAiAgentsQuery(permissions?.read ? teamId : null).data;
  if (!team || agents?.length !== 0) return null;
  if (!permissions?.create) return <p className="text-muted-foreground">{t('emptyAsk')}</p>;
  return (
    <Button size="sm" className="h-8 gap-1.5" asChild>
      <Link href={teamSectionPath(ws, team.ref, 'ai-agents')}>
        <Plus className="size-3.5" />
        {tChat('createAgent')}
      </Link>
    </Button>
  );
}
