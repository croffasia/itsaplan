'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCycleQuery } from '@/services/cycles.service';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePermissions } from '@/hooks/usePermissions';
import type { CycleTab } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import type { CyclesSource } from '@/services/cycles.service';
import { cycleHref } from './utils/cycleHref';
import CycleHeader from './components/detail/CycleHeader';
import CycleIssuesBoard from './components/detail/CycleIssuesBoard';
import CycleProgress from './components/detail/CycleProgress';

// One cycle: its header over the board of the issues planned into it (Issues) and how
// it is going (Progress). Each tab is its own route, the way the initiative's are; the
// route that mounts this page passes it. The report reads the cycle's issues, so a
// role that may not read issues gets no Progress tab. Under Home (`home`) the Shell's
// project is the projects the cycle plans into, merged: its team's, or its own project.
export default function CycleDetailPage({
  cycleId,
  tab,
  home = false,
}: {
  cycleId: number;
  tab: CycleTab;
  home?: boolean;
}) {
  const t = useTranslations('cycles');
  const { project } = useShell();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id ?? null;
  const canReport = usePermissions().can('work_items', 'read');
  const shown: CycleTab = canReport ? tab : 'issues';
  const query = useCycleQuery(cycleId);
  const cycle = query.data;
  useDocumentTitle(
    home
      ? titlePath(!query.isError && cycle?.name, t(`tabs.${shown}`))
      : titlePath(project?.project.name, !query.isError && cycle?.name, t(`tabs.${shown}`)),
  );

  let source: CyclesSource | null = null;
  if (home) source = workspaceId != null ? { workspaceId, projectIds: null } : null;
  else if (project) source = { projectKey: project.project.ref };

  if (!source) return null;
  if (!cycle)
    return query.isLoading ? (
      <Skeleton className="m-6 h-8 w-64" />
    ) : (
      <p className="px-6 py-8 text-sm text-muted-foreground">{t('notFound')}</p>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <CycleHeader
        cycle={cycle}
        source={source}
        linkProgress={canReport && shown !== 'progress'}
        project={canReport ? project : null}
      />
      <Tabs
        value={shown}
        onValueChange={(value) => router.push(cycleHref(ws, source, cycle, value as CycleTab))}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <TabsList variant="line" className="px-6">
          <TabsTrigger value="issues">{t('tabs.issues')}</TabsTrigger>
          {canReport && <TabsTrigger value="progress">{t('tabs.progress')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="issues" className="mt-0 flex min-h-0 flex-1 flex-col">
          {project && <CycleIssuesBoard cycle={cycle} />}
        </TabsContent>
        {canReport && project && (
          <TabsContent
            value="progress"
            className="mt-0 flex min-h-0 flex-1 flex-col overflow-y-auto"
          >
            <CycleProgress project={project} cycle={cycle} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
