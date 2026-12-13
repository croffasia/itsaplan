'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSession } from '@/lib/auth-client';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';
import { useHomeProjects } from '@/hooks/useHomeProjects';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { useWorkspaceProjectIds } from '@/hooks/useWorkspaceProjectIds';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { formatLongDate, toZonedParts } from '@/utils/dates';
import { revScope } from '@/utils/revScopes';
import HomeAsk from './components/HomeAsk';
import HomeClock from './components/HomeClock';
import HomeAside from './components/HomeAside';
import HomeTabs from './components/HomeTabs';

function dayPart(hour: number): 'morning' | 'afternoon' | 'evening' {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

// The page the app opens on. It belongs to no project: it lists the user's work across every
// project of the workspace, with their unread notifications beside it, and asks an agent about
// any of them. The teams and projects picked on a list under Home do not apply here.
export default function HomePage() {
  const t = useTranslations('home');
  const tNav = useTranslations('nav');
  const { data: session } = useSession();
  // The server renders without the viewer's clock and session, so both are read after mount.
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => setNow(new Date().toISOString()), []);
  useDocumentTitle(tNav('home'));
  useLiveRefresh({
    scope: revScope.inbox(null),
    targets: [['notifications'], ['homeCounts'], ['homeIssues']],
  });

  const { loaded, refs, paths } = useHomeProjects();
  const projectIds = useWorkspaceProjectIds(useWorkspaceSlug());
  const ready = loaded && projectIds !== undefined;

  if (!now || !session) return null;
  const { user } = session;
  const name = (user.name || user.email).split(/[\s@]/)[0];
  const hour = Number(toZonedParts(now)?.time.slice(0, 2));

  return (
    // The grid follows the page's own width: the agents panel beside it narrows the page
    // without changing the window.
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-10 px-4 pt-4 pb-20 sm:px-6 sm:pt-6 lg:px-7 lg:pt-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 dir="auto" className="text-3xl font-semibold tracking-tight">
              {t(`greeting.${dayPart(hour)}`, { name })}
            </h1>
            <p className="text-sm text-muted-foreground">{formatLongDate(now)}</p>
          </div>
          <HomeClock />
        </div>
        <div className="grid items-start gap-10 @min-[75rem]:grid-cols-[minmax(0,1fr)_24rem] @min-[90rem]:grid-cols-[minmax(0,1fr)_28rem] @min-[90rem]:gap-12">
          <div className="flex min-w-0 flex-col gap-10">
            <HomeAsk />
            {ready && <HomeTabs user={user} projectIds={projectIds} refs={refs} />}
          </div>
          {ready && <HomeAside userId={user.id} projectIds={projectIds} paths={paths} />}
        </div>
      </div>
    </div>
  );
}
