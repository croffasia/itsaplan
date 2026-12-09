import { useTranslations } from 'next-intl';
import type { AgentCreateTeam } from '@/hooks/useAgentCreateTeams';
import AgentCreateButton from '@/components/common/agent-chat/AgentCreateButton';
import { HOME_ASK_CARD } from '../utils/homeAskCard';

// The question box while no project of the user has an agent to chat with. Whoever may
// create one does it here; anyone else is told who can.
export default function HomeAskEmpty({
  teams,
  onCreate,
}: {
  teams: AgentCreateTeam[];
  onCreate: ((teamId: number) => void) | null;
}) {
  const t = useTranslations('home.ask');

  return (
    <div className={HOME_ASK_CARD}>
      <input
        disabled
        placeholder={t('placeholder')}
        aria-label={t('placeholder')}
        className="cursor-not-allowed bg-transparent px-1 text-base opacity-60 outline-none placeholder:text-muted-foreground"
      />
      <div className="flex min-h-8 flex-wrap items-center gap-3">
        <span className="min-w-0 flex-1 px-1 text-sm text-muted-foreground">
          {t(onCreate ? 'noAgents' : 'noAgentsMember')}
        </span>
        {onCreate && <AgentCreateButton teams={teams} onCreate={onCreate} />}
      </div>
    </div>
  );
}
