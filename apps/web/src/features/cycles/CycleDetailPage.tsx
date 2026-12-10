'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCycleQuery } from '@/services/cycles.service';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { usePermissions } from '@/hooks/usePermissions';
import { cyclePath, type CycleTab } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import CycleHeader from './components/detail/CycleHeader';
import CycleIssuesBoard from './components/detail/CycleIssuesBoard';
import CycleProgress from './components/detail/CycleProgress';

// One cycle: its header over the board of the issues planned into it (Issues) and how
// it is going (Progress). Each tab is its own route, the way the initiative's are; the
// route that mounts this page passes it. The report reads the cycle's issues, so a
// role that may not read issues gets no Progress tab.
export default function CycleDetailPage({ cycleId, tab }: { cycleId: number; tab: CycleTab }) {
  const t = useTranslations('cycles');
  const { project } = useShell();
  const router = useRouter();
  const ws = useWorkspaceSlug();
  const canReport = usePermissions().can('work_items', 'read');
  const shown: CycleTab = canReport ? tab : 'issues';
  const projectKey = project?.project.ref ?? null;
  const query = useCycleQuery(cycleId);
  const cycle = query.data;
  useDocumentTitle(
    titlePath(project?.project.name, !query.isError && cycle?.name, t(`tabs.${shown}`)),
  );

  if (!project || !projectKey) return null;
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
        projectKey={projectKey}
        linkProgress={canReport && shown !== 'progress'}
      />
      <Tabs
        value={shown}
        onValueChange={(value) =>
          router.push(cyclePath(ws, projectKey, cycle.id, value as CycleTab))
        }
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <TabsList variant="line" className="px-6">
          <TabsTrigger value="issues">{t('tabs.issues')}</TabsTrigger>
          {canReport && <TabsTrigger value="progress">{t('tabs.progress')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="issues" className="mt-0 flex min-h-0 flex-1 flex-col">
          <CycleIssuesBoard cycle={cycle} />
        </TabsContent>
        {canReport && (
          <TabsContent value="progress" className="mt-0 flex-1 overflow-y-auto">
            <CycleProgress project={project} cycle={cycle} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
