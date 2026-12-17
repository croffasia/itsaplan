'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cyclesPath, homeCyclesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useCycleQuery } from '@/services/cycles.service';
import { useProjectsQuery } from '@/services/projects.service';
import HomeBreadcrumbPlace from './HomeBreadcrumbPlace';

// The header title on a cycle page: Cycles › cycle name, with Cycles leading to the
// project's cycles. Under Home it reads Cycles › team › project › cycle name, or
// Cycles › team › cycle name for a team cycle. Renaming a cycle happens in its edit
// dialog, so the name here is plain text.
export default function CycleBreadcrumb({
  projectKey,
  cycleId,
}: {
  projectKey: string | null;
  cycleId: number;
}) {
  const t = useTranslations('nav');
  const ws = useWorkspaceSlug();
  const cycle = useCycleQuery(cycleId).data;
  const projects = useProjectsQuery(projectKey == null).data;
  const listHref = projectKey ? cyclesPath(ws, projectKey) : homeCyclesPath(ws);
  const project = projects?.find((p) => p.id === cycle?.projectId);
  // Any project of the team names it: a team cycle has no project of its own.
  const teamOf = project ?? projects?.find((p) => p.teamId === cycle?.teamId);

  return (
    <nav className="flex min-w-0 items-center gap-1.5" aria-label={t('cycles')}>
      <Link href={listHref} className="shrink-0 text-muted-foreground hover:text-foreground">
        {t('cycles')}
      </Link>
      <ChevronRight
        className="size-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
        aria-hidden
      />
      {projectKey == null && teamOf && (
        <HomeBreadcrumbPlace
          list="cycles"
          listHref={listHref}
          team={{ id: teamOf.teamId, name: teamOf.teamName }}
          project={
            project && { id: project.id, name: project.name, href: cyclesPath(ws, project.ref) }
          }
        />
      )}
      <span dir="auto" className="truncate font-medium" aria-current="page">
        {cycle?.name ?? '…'}
      </span>
    </nav>
  );
}
