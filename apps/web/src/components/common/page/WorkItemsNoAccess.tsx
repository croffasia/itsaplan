'use client';

import { useTranslations } from 'next-intl';

export default function WorkItemsNoAccess() {
  const t = useTranslations('workItems');
  return (
    <div className="flex h-full flex-1 items-center justify-center px-4 text-center text-sm text-muted-foreground">
      {t('noAccess')}
    </div>
  );
}
