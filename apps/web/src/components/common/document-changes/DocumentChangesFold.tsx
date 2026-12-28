'use client';

import { ChevronsUpDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function DocumentChangesFold({
  count,
  onOpen,
}: {
  count: number;
  onOpen: () => void;
}) {
  const t = useTranslations('documents.changes');
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="my-2 w-full justify-center text-muted-foreground"
      onClick={onOpen}
    >
      <ChevronsUpDown />
      {t('unchanged', { count })}
    </Button>
  );
}
