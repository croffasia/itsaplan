'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { notesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useNoteBoardQuery } from '@/services/noteBoards.service';

// The header title on a note board opened in its project: Notes › board name.
export default function NoteBoardProjectBreadcrumb({
  projectRef,
  boardId,
}: {
  projectRef: string;
  boardId: number;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const name = useNoteBoardQuery(projectRef, boardId).data?.name;

  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <Link
        href={notesPath(ws, projectRef)}
        className="shrink-0 text-muted-foreground hover:text-foreground"
      >
        {t('notes')}
      </Link>
      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" />
      <span dir="auto" className="truncate font-medium">
        {name ?? '…'}
      </span>
    </span>
  );
}
