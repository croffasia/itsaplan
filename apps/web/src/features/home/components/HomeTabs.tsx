import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useHomeReadsWorkItems } from '@/hooks/useHomeReadsWorkItems';
import { useShell } from '@/context/shellContext';
import TabCount from '@/components/common/TabCount';
import ListSkeleton from '@/components/common/skeleton/ListSkeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAwaitingInitiativesQuery, useHomeCountsQuery } from '../services/home.service';
import type { HomeDates } from '../utils/homeDue';
import HomeForYou from './HomeForYou';
import HomeInitiatives from './HomeInitiatives';
import HomeInvites from './HomeInvites';
import HomeMyIssues from './HomeMyIssues';

// The user's work in the scope, one list per tab, and the invitations waiting for them. A tab
// reads its list when it opens; the counts come at once. The page opens on the first tab that
// holds something, and stays on it when that tab empties.
export default function HomeTabs({
  dates,
  user,
  projectIds,
  refs,
}: {
  dates: HomeDates;
  user: { id: string; email: string; emailVerified: boolean };
  projectIds: number[] | null;
  refs: Map<number, string>;
}) {
  const t = useTranslations('home.tabs');
  const tNav = useTranslations('nav');
  const [tab, setTab] = useState<string>();
  const { weekEnd, cycleEnd } = dates;
  const countsQuery = useHomeCountsQuery(projectIds, weekEnd, cycleEnd);
  const initiativesQuery = useAwaitingInitiativesQuery(useCurrentWorkspace()?.id, weekEnd);
  const openIssue = useShell().onOpenHomeIssue;
  const readsWorkItems = useHomeReadsWorkItems();
  const tabs = [
    ...(readsWorkItems
      ? [
          { value: 'forYou', label: t('forYou'), count: countsQuery.data?.forYou },
          { value: 'myIssues', label: t('myIssues'), count: countsQuery.data?.myIssues },
        ]
      : []),
    { value: 'initiatives', label: tNav('initiatives'), count: initiativesQuery.data?.length },
    { value: 'invites', label: t('invites'), count: countsQuery.data?.invites },
  ];

  if (!tab && !countsQuery.isPending && !initiativesQuery.isPending) {
    setTab((tabs.find((one) => one.count) ?? tabs[0]!).value);
  }

  return (
    <Tabs value={tab ?? ''} onValueChange={setTab} className="min-w-0 gap-2">
      <div className="border-b">
        <TabsList
          aria-label={t('label')}
          variant="line"
          className="scrollbar-none! overflow-x-auto overflow-y-hidden border-b-0 ps-3"
        >
          {tabs.map((one) => (
            <TabsTrigger key={one.value} value={one.value}>
              {one.label}
              <TabCount count={one.count} />
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {!tab && <ListSkeleton rows={5} />}
      <TabsContent value="forYou">
        <HomeForYou
          dates={dates}
          userId={user.id}
          projectIds={projectIds}
          refs={refs}
          onOpenIssue={openIssue}
        />
      </TabsContent>
      <TabsContent value="myIssues">
        <HomeMyIssues
          dates={dates}
          userId={user.id}
          projectIds={projectIds}
          onOpenIssue={openIssue}
        />
      </TabsContent>
      <TabsContent value="initiatives">
        <HomeInitiatives dates={dates} />
      </TabsContent>
      <TabsContent value="invites">
        <HomeInvites user={user} />
      </TabsContent>
    </Tabs>
  );
}
