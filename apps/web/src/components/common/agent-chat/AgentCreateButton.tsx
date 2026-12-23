import { useTranslations } from 'next-intl';
import TeamCreateButton from '@/components/common/TeamCreateButton';
import type { TeamChoice } from '@/components/common/TeamPickMenu';

// Creates an agent in one of `teams`.
export default function AgentCreateButton({
  teams,
  onCreate,
  align,
  compact,
}: {
  teams: TeamChoice[];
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
