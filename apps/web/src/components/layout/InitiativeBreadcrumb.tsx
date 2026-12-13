'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { homeInitiativesPath, initiativesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useInitiativeQuery } from '@/services/initiatives.service';

// The header title on an initiative page: Initiatives › initiative name, the Initiatives of the
// project `projectKey` or of Home.
export default function InitiativeBreadcrumb({
  projectKey,
  initiativeId,
}: {
  projectKey: string | null;
  initiativeId: number;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const initiative = useInitiativeQuery(initiativeId).data;
  const listHref = projectKey ? initiativesPath(ws, projectKey) : homeInitiativesPath(ws);

  return (
    <nav className="flex min-w-0 items-center gap-1.5" aria-label={t('initiatives')}>
      <Link href={listHref} className="shrink-0 text-muted-foreground hover:text-foreground">
        {t('initiatives')}
      </Link>
      <ChevronRight
        className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
        aria-hidden
      />
      <span dir="auto" className="max-w-md truncate font-medium" aria-current="page">
        {initiative?.title ?? '…'}
      </span>
    </nav>
  );
}
