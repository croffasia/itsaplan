import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';

// The list of integrations when the search, or else the filter, matches none.
export default function TeamIntegrationsNoMatch({
  searchTerm,
}: {
  searchTerm: string | undefined;
}) {
  const t = useTranslations('teams.integrations');
  return (
    <EmptyState
      title={t('nothingFound')}
      description={
        searchTerm === undefined ? t('noKindMatches') : t('noMatches', { query: searchTerm })
      }
    />
  );
}
