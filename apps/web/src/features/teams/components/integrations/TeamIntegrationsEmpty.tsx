import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import TeamIntegrationsEmptyArt from './TeamIntegrationsEmptyArt';

// What an integration is, for a team with none. `children` holds the button that adds one; without
// it the reader is told whom to ask.
export default function TeamIntegrationsEmpty({ children }: { children: ReactNode }) {
  const t = useTranslations('teams.integrations');

  return (
    <EmptyState
      art={<TeamIntegrationsEmptyArt />}
      title={t('empty')}
      description={t('emptyHint')}
      docs="integrations"
    >
      {children || <p className="text-muted-foreground">{t('emptyAsk')}</p>}
    </EmptyState>
  );
}
