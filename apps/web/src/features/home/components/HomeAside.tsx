import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useHomeAsideTabs } from '@/cloud';
import { useCurrentWorkspace } from '@/hooks/useCurrentWorkspace';
import { useInboxUnread } from '@/hooks/useInboxUnread';
import type { HomeAsideTabProps } from '@/utils/homeAsideTabs';
import { homeInboxPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import HomeAsideLink from './HomeAsideLink';
import HomeTabCount from './HomeTabCount';
import HomeInbox from './HomeInbox';

// The column beside the home page's lists: the inbox with the workspace's unread count, and the
// tabs an edition adds. The tab opened last is kept per user in this browser.
export default function HomeAside({ userId, ...props }: HomeAsideTabProps & { userId: string }) {
  const t = useTranslations('home.inbox');
  const ws = useWorkspaceSlug();
  const workspaceId = useCurrentWorkspace()?.id;
  const unread = useInboxUnread(workspaceId ? { workspaceId } : null).data;
  const tabs = useHomeAsideTabs(
    [
      {
        id: 'inbox',
        label: t('title'),
        badge: unread,
        link: { href: homeInboxPath(ws), label: t('open') },
        Component: HomeInbox,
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

  if (tabs.length === 1) {
    const [{ label, badge, link, Component }] = tabs;
    return (
      <aside aria-labelledby="home-aside" className="flex min-w-0 flex-col gap-2">
        <div className="flex h-8 items-center justify-between gap-2">
          <h2 id="home-aside" className="flex items-center gap-1.5 ps-3 text-sm font-medium">
            {label}
            <HomeTabCount count={badge} />
          </h2>
          <HomeAsideLink link={link} />
        </div>
        <Component {...props} />
      </aside>
    );
  }
  return (
    <Tabs asChild value={active.id} onValueChange={pick} className="min-w-0 gap-2">
      <aside>
        <div className="flex items-end justify-between gap-2 border-b">
          <TabsList
            variant="line"
            className="min-w-0 scrollbar-none! overflow-x-auto overflow-y-hidden border-b-0 ps-3"
          >
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>
                {tab.label}
                <HomeTabCount count={tab.badge} />
              </TabsTrigger>
            ))}
          </TabsList>
          <HomeAsideLink link={active.link} />
        </div>
        {tabs.map(({ id, Component }) => (
          <TabsContent key={id} value={id}>
            <Component {...props} />
          </TabsContent>
        ))}
      </aside>
    </Tabs>
  );
}
