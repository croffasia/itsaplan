import type { ReactNode } from 'react';
import { ShellNotice } from '@/cloud';
import PageBackButton from '@/components/common/page/PageBackButton';
import { Separator } from '@/components/ui/separator';
import TeamsPageRail from './TeamsPageRail';

// The chrome of the teams page, which is full height and outside the app shell: its
// own top bar with a back link and a label, then the rail of workspaces, the list
// beside it, left out while there is none, and the rest of the columns, which the
// children bring. Below `lg` the rails are hidden, and the bar holds `menu`, which opens
// them over the page, and `crumbs`, which names the page.
export default function TeamsPageView({
  label,
  menu,
  crumbs,
  rail,
  list,
  children,
}: {
  label: string;
  menu: ReactNode;
  crumbs: ReactNode;
  rail: ReactNode;
  list: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex h-svh flex-col bg-background">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <div className="contents lg:hidden">
          {menu}
          <Separator orientation="vertical" className="me-1 h-4" />
          {crumbs}
        </div>
        <div className="hidden lg:contents">
          <PageBackButton />
          <span className="text-sm font-medium">{label}</span>
        </div>
      </header>
      <ShellNotice />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {rail}
        {list && <TeamsPageRail className="w-64">{list}</TeamsPageRail>}
        {children}
      </div>
    </div>
  );
}
