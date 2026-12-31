'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import LoadFailed from '@/components/common/page/LoadFailed';
import type { Project } from '@/lib/api/endpoints/projects';
import type { Team } from '@/lib/api/endpoints/teams';
import type { WorkspaceSummary } from '@/lib/api/endpoints/workspaces';
import { useProjectsQuery } from '@/services/projects.service';
import { useTeamsQuery } from '@/services/teams.service';
import { useWorkspacesQuery } from '@/services/workspaces.service';

export interface LegacyLists {
  projects: Project[];
  teams: Team[];
  workspaces: WorkspaceSummary[];
}

// Sends a legacy path (/project/MKT/…, /MKT-42, /issue/:id, /<team>/…, /home/…,
// /workspaces/:id/…) to its current one. `resolve` finds what it names among
// the viewer's own projects, teams and workspaces and builds the new path; anything it
// cannot place, such as a key two of their teams share, lands on the app root. The query and
// the anchor (#comment-7) go along. Nothing happens while `waiting` is set. A list that cannot
// be read is said so, with a retry.
export default function LegacyRedirect({
  resolve,
  waiting,
}: {
  resolve: (lists: LegacyLists) => string | null | undefined;
  waiting?: boolean;
}) {
  const t = useTranslations('common');
  const router = useRouter();
  const projectsQuery = useProjectsQuery();
  const teamsQuery = useTeamsQuery();
  const workspacesQuery = useWorkspacesQuery();
  const { data: projects } = projectsQuery;
  const { data: teams } = teamsQuery;
  const { data: workspaces } = workspacesQuery;
  const failed = [projectsQuery, teamsQuery, workspacesQuery].filter(
    (query) => query.isLoadingError,
  );

  useEffect(() => {
    if (!waiting && projects && teams && workspaces) {
      const target = resolve({ projects, teams, workspaces });
      router.replace(target ? `${target}${window.location.search}${window.location.hash}` : '/');
    }
  }, [waiting, projects, teams, workspaces, resolve, router]);

  if (failed.length > 0) {
    return (
      <div className="flex h-svh flex-col bg-background">
        <LoadFailed onRetry={() => failed.forEach((query) => void query.refetch())} />
      </div>
    );
  }

  return (
    <div className="flex h-svh items-center justify-center bg-background text-sm text-muted-foreground">
      {t('loading')}
    </div>
  );
}
