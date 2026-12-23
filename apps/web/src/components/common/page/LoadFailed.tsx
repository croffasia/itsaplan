import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { EmptyState } from './EmptyState';

// Stands for a list whose read failed, so it is not taken for an empty one.
export default function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('common.loadFailed');
  return (
    <EmptyState title={t('title')} description={t('hint')}>
      <Button size="sm" variant="ghost" onClick={onRetry}>
        {t('retry')}
      </Button>
    </EmptyState>
  );
}
