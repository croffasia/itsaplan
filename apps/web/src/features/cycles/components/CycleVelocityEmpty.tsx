'use client';

import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import CycleVelocityEmptyArt from './CycleVelocityEmptyArt';

// What velocity is, before the first cycle has finished.
export default function CycleVelocityEmpty() {
  const t = useTranslations('cycles.velocity');
  return (
    <EmptyState
      art={<CycleVelocityEmptyArt />}
      title={t('emptyTitle')}
      description={t('emptyDescription')}
      docs="cycles#velocity"
    />
  );
}
