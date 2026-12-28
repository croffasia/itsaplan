'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { usePermissions } from '@/hooks/usePermissions';

export default function CyclesLayout({ children }: { children: ReactNode }) {
  const t = useTranslations('cycles');
  const { project } = useShell();
  const { can } = usePermissions();

  if (!project || can('cycles', 'read')) return children;
  return (
    <div className="flex h-full items-center justify-center px-4 text-center text-sm text-muted-foreground">
      {t('noAccess')}
    </div>
  );
}
