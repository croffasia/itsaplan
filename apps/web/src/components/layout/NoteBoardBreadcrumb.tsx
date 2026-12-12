'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useSession } from '@/lib/auth-client';
import { homeNotesPath, notesPath } from '@/utils/paths';
import { useHomeScope } from '@/hooks/useHomeScope';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useNoteBoardQuery } from '@/services/noteBoards.service';

const linkClass = 'shrink-0 text-muted-foreground hover:text-foreground';
const separator = (
  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
);

// The header title on a note board opened from the Home's Notes: Notes › team › project ›
// board. The team and the project lead to the Notes list with its teams and projects filter set
// to them. The project's address is its own Notes, so a new tab opens them inside the project.
export default function NoteBoardBreadcrumb({
  projectRef,
  boardId,
}: {
  projectRef: string;
  boardId: number;
}) {
  const t = useTranslations('nav');
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const { data: session } = useSession();
  const scope = useHomeScope(session?.user.id ?? '', 'notes');
  const shellProject = useShell().project?.project;
  const project = shellProject?.ref === projectRef ? shellProject : undefined;
  // Read only once the page has found the project among those of the workspace, as the page does.
  const name = useNoteBoardQuery(project ? projectRef : null, boardId).data?.name;
  const listHref = homeNotesPath(ws);

  return (
    <nav className="flex min-w-0 items-center gap-1.5" aria-label={t('notes')}>
      <Link href={listHref} className={linkClass}>
        {t('notes')}
      </Link>
      {separator}
      {project && (
        <span className="contents max-md:hidden">
          <Link
            href={listHref}
            onClick={() => scope.only('teamIds', project.teamId)}
            dir="auto"
            className={`${linkClass} max-w-40 truncate`}
          >
            {project.teamName}
          </Link>
          {separator}
          <Link
            href={notesPath(ws, project.ref)}
            onNavigate={(e) => {
              e.preventDefault();
              scope.only('projectIds', project.id);
              router.push(listHref);
            }}
            dir="auto"
            className={`${linkClass} max-w-48 truncate`}
          >
            {project.name}
          </Link>
          {separator}
        </span>
      )}
      <span dir="auto" className="truncate font-medium" aria-current="page">
        {name ?? '…'}
      </span>
    </nav>
  );
}
