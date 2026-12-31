import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useHomeAsideTabs } from '@/cloud';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useDiscussionsUnread } from '@/hooks/useDiscussionsUnread';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import type { HomeAsideTabProps } from '@/utils/homeAsideTabs';
import { homeDiscussionsPath, homeInboxPath, homeSectionPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { useApprovalCountsQuery } from '@/services/agentApprovals.service';
import TabCount from '@/components/common/TabCount';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import HomeAsideLink from './HomeAsideLink';
import HomeDiscussions from './HomeDiscussions';
import HomeInbox from './HomeInbox';
import HomeRequests from './HomeRequests';

// The column beside the home page's lists: the inbox and the discussions, each with what is
// unread in the workspace, the requests that wait for the person, and the tabs an edition adds.
// The tab opened last is kept per user in this browser.
export default function HomeAside({ userId, ...props }: HomeAsideTabProps & { userId: string }) {
  const t = useTranslations('home');
  const tDiscussions = useTranslations('discussions');
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id;
  const unread = useInboxUnread(workspaceId ? { workspaceId } : null).data;
  const requests = useApprovalCountsQuery(workspaceId ? { workspaceId } : null).data?.mine;
  const unreadDiscussions = useDiscussionsUnread(workspaceId ?? null).data;
  const tabs = useHomeAsideTabs(
    [
      {
        id: 'inbox',
        label: t('inbox.title'),
        badge: unread,
        link: { href: homeInboxPath(ws), label: t('inbox.open') },
        Component: HomeInbox,
      },
      {
        id: 'requests',
        label: t('requests.title'),
        badge: requests,
        link: { href: homeSectionPath(ws, 'requests'), label: t('requests.open') },
        Component: HomeRequests,
      },
      {
        id: 'discussions',
        label: tDiscussions('title'),
        badge: unreadDiscussions,
        link: { href: homeDiscussionsPath(ws), label: t('discussions.open') },
        Component: HomeDiscussions,
      },
    ],
    props.projectIds,
  );
  const storeKey = `home:${userId}:asideTab`;
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    try {
      setPicked(localStorage.getItem(storeKey));
    } catch {
      // Without browser storage the first tab opens.
    }
  }, [storeKey]);
  const active = tabs.find((tab) => tab.id === picked) ?? tabs[0];

  const pick = (id: string) => {
    setPicked(id);
    try {
      localStorage.setItem(storeKey, id);
    } catch {
      // The tab stays open for this visit.
    }
  };

  if (!active) return null;
  return (
    <Tabs asChild value={active.id} onValueChange={pick} className="min-w-0 gap-2">
      <aside>
        <div className="flex border-b">
          <TabsList
            variant="line"
            className="min-w-0 scrollbar-none! overflow-x-auto overflow-y-hidden border-b-0 ps-3"
          >
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>
                {tab.label}
                <TabCount count={tab.badge} />
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map(({ id, link, Component }) => (
          <TabsContent key={id} value={id} className="flex flex-col gap-1">
            <HomeAsideLink link={link} className="w-full" />
            <Component {...props} />
          </TabsContent>
        ))}
      </aside>
    </Tabs>
  );
}
