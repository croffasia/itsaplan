import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useShell } from '@/context/shellContext';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAwaitingInitiativesQuery, useHomeCountsQuery } from '../services/home.service';
import { cycleEndWindow, weekEndOf } from '../utils/homeDue';
import HomeForYou from './HomeForYou';
import HomeInitiatives from './HomeInitiatives';
import HomeInvites from './HomeInvites';
import HomeMyIssues from './HomeMyIssues';
import HomeTabCount from './HomeTabCount';

// The user's work in the scope, one list per tab, and the invitations waiting for them. A tab
// reads its list when it opens; the counts come at once.
export default function HomeTabs({
  user,
  projectIds,
  refs,
}: {
  user: { id: string; email: string; emailVerified: boolean };
  projectIds: number[] | null;
  refs: Map<number, string>;
}) {
  const t = useTranslations('home.tabs');
  const tNav = useTranslations('nav');
  const [tab, setTab] = useState('forYou');
  const now = new Date();
  const weekEnd = weekEndOf(now);
  const counts = useHomeCountsQuery(projectIds, weekEnd, cycleEndWindow(now)).data;
  const awaiting = useAwaitingInitiativesQuery(useCurrentWorkspace()?.id, weekEnd).data;
  const openIssue = useShell().onOpenHomeIssue;

  return (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-2">
      <div className="border-b">
        <TabsList
          aria-label={t('label')}
          variant="line"
          className="scrollbar-none! overflow-x-auto overflow-y-hidden border-b-0 ps-3"
        >
          <TabsTrigger value="forYou">
            {t('forYou')}
            <HomeTabCount count={counts?.forYou} />
          </TabsTrigger>
          <TabsTrigger value="myIssues">
            {t('myIssues')}
            <HomeTabCount count={counts?.myIssues} />
          </TabsTrigger>
          <TabsTrigger value="initiatives">
            {tNav('initiatives')}
            <HomeTabCount count={awaiting?.length} />
          </TabsTrigger>
          <TabsTrigger value="invites">
            {t('invites')}
            <HomeTabCount count={counts?.invites} />
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="forYou">
        <HomeForYou userId={user.id} projectIds={projectIds} refs={refs} onOpenIssue={openIssue} />
      </TabsContent>
      <TabsContent value="myIssues">
        <HomeMyIssues userId={user.id} projectIds={projectIds} onOpenIssue={openIssue} />
      </TabsContent>
      <TabsContent value="initiatives">
        <HomeInitiatives />
      </TabsContent>
      <TabsContent value="invites">
        <HomeInvites user={user} />
      </TabsContent>
    </Tabs>
  );
}
