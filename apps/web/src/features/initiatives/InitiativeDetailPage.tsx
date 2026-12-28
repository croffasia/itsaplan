'use client';

import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useShell } from '@/context/shellContext';
import { useHomeReadsWorkItems } from '@/hooks/useHomeReadsWorkItems';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { usePermissions } from '@/hooks/usePermissions';
import { revScope } from '@/utils/revScopes';
import type { InitiativeTab } from '@/utils/paths';
import { qk } from '@/services/queryKeys';
import { useInitiativeQuery } from '@/services/initiatives.service';
import { titlePath, useDocumentTitle } from '@/hooks/useDocumentTitle';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import WorkItemsNoAccess from '@/components/common/page/WorkItemsNoAccess';
import PageSkeleton from '@/components/common/skeleton/PageSkeleton';
import InitiativeHeader from './components/detail/InitiativeHeader';
import InitiativeIssuesBoard from './components/detail/InitiativeIssuesBoard';
import InitiativeOverview from './components/detail/InitiativeOverview';
import InitiativeProgress from './components/detail/InitiativeProgress';
import { useInitiativeHref } from './hooks/useInitiativeHref';

// One initiative: a header of its properties, then its description (Overview), how
// it is going (Progress) and the work items board over its linked issues (Issues).
// Each tab is its own route, so the open tab survives a reload; the route that
// mounts this page passes it. In a project the board holds that project's issues; under Home
// (`home`) the Shell's project is the projects holding its issues, merged.
export default function InitiativeDetailPage({
  initiativeId,
  tab = 'overview',
  home = false,
}: {
  initiativeId: number;
  tab?: InitiativeTab;
  home?: boolean;
}) {
  const t = useTranslations('initiatives');
  const { project } = useShell();
  const router = useRouter();
  const hrefOf = useInitiativeHref(home);
  const { can } = usePermissions();
  const homeReads = useHomeReadsWorkItems();
  const readsWorkItems = home ? homeReads : can('work_items', 'read');

  const query = useInitiativeQuery(initiativeId);
  const initiative = query.data;
  const projectRef = home ? null : (project?.project.ref ?? null);
  useDocumentTitle(
    home
      ? titlePath(!query.isError && initiative?.title, t(`detailTabs.${tab}`))
      : titlePath(
          project?.project.name,
          !query.isError && initiative?.title,
          t(`detailTabs.${tab}`),
        ),
  );

  // Refetch the initiative (progress/health), its files, its linked Docs, its feed
  // and the board issues of its projects when its linked issues or its own fields change.
  useLiveRefresh({
    scope: revScope.initiative(initiativeId),
    targets: [
      qk.initiative(initiativeId),
      qk.initiativeAttachments(initiativeId),
      qk.initiativeFeed(initiativeId),
      projectRef
        ? qk.initiativeDocumentLinks(projectRef, initiativeId)
        : qk.initiativeDocumentLinksAcross(initiativeId),
      ...(initiative?.projects ?? []).map((p) => qk.boardIssues(p.ref)),
    ],
    enabled: !!initiative,
  });

  if (!home && !project) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {query.isLoading ? (
        <PageSkeleton className="mx-0 max-w-none p-4 sm:p-6 lg:p-7" />
      ) : !initiative ? (
        <p className="p-4 text-sm text-muted-foreground sm:p-6 lg:p-7">{t('notFound')}</p>
      ) : (
        <>
          <InitiativeHeader initiative={initiative} projectKey={projectRef} />
          <Tabs
            value={tab}
            onValueChange={(value) => router.push(hrefOf(initiativeId, value as InitiativeTab))}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="px-4 pt-3 sm:px-6 lg:px-7">
              <TabsList variant="line">
                <TabsTrigger value="overview">{t('detailTabs.overview')}</TabsTrigger>
                <TabsTrigger value="progress">{t('detailTabs.progress')}</TabsTrigger>
                {readsWorkItems && (
                  <TabsTrigger value="issues">{t('detailTabs.issues')}</TabsTrigger>
                )}
              </TabsList>
            </div>
            <TabsContent value="overview" className="mt-0 flex min-h-0 flex-1 flex-col">
              <InitiativeOverview initiative={initiative} projectKey={projectRef} />
            </TabsContent>
            <TabsContent value="progress" className="mt-0 flex-1 overflow-y-auto">
              <InitiativeProgress initiative={initiative} project={project} home={home} />
            </TabsContent>
            <TabsContent value="issues" className="mt-0 flex min-h-0 flex-1 flex-col">
              {readsWorkItems ? (
                <InitiativeIssuesBoard initiative={initiative} />
              ) : (
                <WorkItemsNoAccess />
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
