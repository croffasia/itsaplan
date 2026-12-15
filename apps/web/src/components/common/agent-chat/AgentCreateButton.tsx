import { useTranslations } from 'next-intl';
import type { AgentCreateTeam } from '@/hooks/useAgentCreateTeams';
import TeamCreateButton from '@/components/common/TeamCreateButton';

// Creates an agent in one of `teams`.
export default function AgentCreateButton({
  teams,
  onCreate,
  align,
  compact,
}: {
  teams: AgentCreateTeam[];
  onCreate: (teamId: number) => void;
  align?: 'center' | 'end';
  compact?: boolean;
}) {
  const t = useTranslations('aiChat');
  return (
    <TeamCreateButton
      teams={teams}
      label={t('createAgent')}
      heading={t('createIn')}
      onCreate={onCreate}
      align={align}
      compact={compact}
    />
  );
}
