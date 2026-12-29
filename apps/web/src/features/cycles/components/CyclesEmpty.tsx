'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import CyclesEmptyArt from './CyclesEmptyArt';

// What a cycle is, where there are none. Offers a new one when `onCreate` is set.
export default function CyclesEmpty({ onCreate }: { onCreate?: () => void }) {
  const t = useTranslations('cycles');
  return (
    <EmptyState
      art={<CyclesEmptyArt />}
      title={t('emptyTitle')}
      description={t('emptyDescription')}
      docs="cycles"
    >
      {onCreate && (
        <Button size="sm" onClick={onCreate}>
          <Plus />
          {t('newCycle')}
        </Button>
      )}
    </EmptyState>
  );
}
