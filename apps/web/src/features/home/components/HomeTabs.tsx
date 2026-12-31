import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useHomeTabs } from '@/cloud';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useHomeReadsWorkItems } from '@/hooks/useHomeReadsWorkItems';
import type { HomeTabProps } from '@/utils/homeTabs';
import TabCount from '@/components/common/TabCount';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAwaitingInitiativesQuery, useHomeCountsQuery } from '../services/home.service';
import HomeForYou from './HomeForYou';
import HomeInitiatives from './HomeInitiatives';
import HomeInvites from './HomeInvites';
import HomeMyIssues from './HomeMyIssues';

// The user's work in the scope, one list per tab, the invitations waiting for them, and the tabs
// an edition adds. A tab reads its list when it opens; the counts come at once. The page opens on
// the first tab that holds something, and stays on it when that tab empties.
export default function HomeTabs(props: HomeTabProps) {
  const t = useTranslations('home.tabs');
  const tNav = useTranslations('nav');
  const [picked, setPicked] = useState<string>();
  const { projectIds, dates } = props;
  const { weekEnd, cycleEnd } = dates;
  const countsQuery = useHomeCountsQuery(projectIds, weekEnd, cycleEnd);
  const initiativesQuery = useAwaitingInitiativesQuery(useCurrentWorkspace()?.id, weekEnd);
  const readsWorkItems = useHomeReadsWorkItems();
  const counts = countsQuery.data;
  const { tabs, pending } = useHomeTabs(
    [
      ...(readsWorkItems
        ? [
            { id: 'forYou', label: t('forYou'), count: counts?.forYou, Component: HomeForYou },
            {
              id: 'myIssues',
              label: t('myIssues'),
              count: counts?.myIssues,
              Component: HomeMyIssues,
            },
          ]
        : []),
      {
        id: 'initiatives',
        label: tNav('initiatives'),
        count: initiativesQuery.data?.length,
        Component: HomeInitiatives,
      },
      { id: 'invites', label: t('invites'), count: counts?.invites, Component: HomeInvites },
    ],
    projectIds,
  );
  const active = tabs.find((tab) => tab.id === picked);

  if (!pending && tabs.length === 0) return null;
  if (!active && !pending && !countsQuery.isPending && !initiativesQuery.isPending) {
    setPicked((tabs.find((tab) => tab.count) ?? tabs[0]!).id);
  }

  return (
    <Tabs value={active?.id ?? ''} onValueChange={setPicked} className="min-w-0 gap-2">
      <div className="border-b">
        <TabsList
          aria-label={t('label')}
          variant="line"
          className="scrollbar-none! overflow-x-auto overflow-y-hidden border-b-0 ps-3"
        >
          {tabs.map((tab) => (
            <TabsTrigger key={tab.id} value={tab.id}>
              {tab.label}
              <TabCount count={tab.count} />
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {!active && <ListSkeleton rows={5} />}
      {tabs.map(({ id, Component }) => (
        <TabsContent key={id} value={id}>
          <Component {...props} />
        </TabsContent>
      ))}
    </Tabs>
  );
}
