import type { ComponentProps } from 'react';
import { useTranslations } from 'next-intl';
import TeamCreateButton from '@/components/common/TeamCreateButton';

// Creates an agent in one of `teams`.
export default function AgentCreateButton({
  teams,
  onCreate,
  align,
  variant,
}: Pick<ComponentProps<typeof TeamCreateButton>, 'teams' | 'onCreate' | 'align' | 'variant'>) {
  const t = useTranslations('aiChat');
  return (
    <TeamCreateButton
      teams={teams}
      label={t('createAgent')}
      heading={t('createIn')}
      onCreate={onCreate}
      align={align}
      variant={variant}
    />
  );
}
