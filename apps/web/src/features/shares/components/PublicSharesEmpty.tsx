import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import PublicSharesEmptyArt from './PublicSharesEmptyArt';

export default function PublicSharesEmpty({ sharingEnabled }: { sharingEnabled: boolean }) {
  const t = useTranslations('common.share');
  return (
    <EmptyState
      art={<PublicSharesEmptyArt />}
      title={t(sharingEnabled ? 'overviewEmptyTitle' : 'overviewOffTitle')}
      description={t(sharingEnabled ? 'overviewEmptyDescription' : 'overviewOffDescription')}
      docs="public-links"
    />
  );
}
