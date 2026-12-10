'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { initiativesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useInitiativeQuery } from '@/services/initiatives.service';

// The header title on an initiative page: Initiatives › initiative name.
export default function InitiativeBreadcrumb({
  projectKey,
  initiativeId,
}: {
  projectKey: string | null;
  initiativeId: number;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const title = useInitiativeQuery(initiativeId).data?.title;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link
        href={projectKey ? initiativesPath(ws, projectKey) : '/'}
        className="truncate text-muted-foreground hover:text-foreground"
      >
        {t('initiatives')}
      </Link>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      <span dir="auto" className="max-w-md truncate font-medium">
        {title ?? '…'}
      </span>
    </span>
  );
}
