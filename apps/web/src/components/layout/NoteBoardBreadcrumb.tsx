'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { homeNotesPath, notesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useNoteBoardQuery } from '@/services/noteBoards.service';
import HomeBreadcrumbPlace from './HomeBreadcrumbPlace';

// The header title on a note board opened from the Home's Notes: Notes › team › project › board.
export default function NoteBoardBreadcrumb({
  projectRef,
  boardId,
}: {
  projectRef: string;
  boardId: number;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const shellProject = useShell().project?.project;
  const project = shellProject?.ref === projectRef ? shellProject : undefined;
  // Read only once the page has found the project among those of the workspace, as the page does.
  const name = useNoteBoardQuery(project ? projectRef : null, boardId).data?.name;
  const listHref = homeNotesPath(ws);

  return (
    <nav className="flex min-w-0 items-center gap-1.5" aria-label={t('notes')}>
      <Link href={listHref} className="shrink-0 text-muted-foreground hover:text-foreground">
        {t('notes')}
      </Link>
      <ChevronRight
        className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
        aria-hidden
      />
      {project && (
        <HomeBreadcrumbPlace
          list="notes"
          listHref={listHref}
          team={{ id: project.teamId, name: project.teamName }}
          project={{ id: project.id, name: project.name, href: notesPath(ws, project.ref) }}
        />
      )}
      <span dir="auto" className="truncate font-medium" aria-current="page">
        {name ?? '…'}
      </span>
    </nav>
  );
}
