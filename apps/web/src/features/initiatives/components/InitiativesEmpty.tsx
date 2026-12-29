'use client';

import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { EmptyState } from '@/components/common/page/EmptyState';
import { Button } from '@/components/ui/button';
import InitiativesEmptyArt from './InitiativesEmptyArt';

// What an initiative is, where there are none. Offers a new one when `onCreate` is set.
export default function InitiativesEmpty({ onCreate }: { onCreate?: () => void }) {
  const t = useTranslations('initiatives');
  return (
    <EmptyState
      art={<InitiativesEmptyArt />}
      title={t('emptyTitle')}
      description={t('emptyDescription')}
      docs="initiatives"
    >
      {onCreate && (
        <Button size="sm" onClick={onCreate}>
          <Plus />
          {t('newInitiative')}
        </Button>
      )}
    </EmptyState>
  );
}
