import type { ReactNode } from 'react';
import { SidebarFooterAction } from '@/cloud';
import {
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarSeparator,
} from '@/components/ui/sidebar';
import SidebarBrandFooter from '@/components/brand/SidebarBrandFooter';

// The separator is as wide as its parent by default, past the margin at its end.
const LINE = 'data-[orientation=horizontal]:w-auto';

// The panel beside the rail: the space's name with its action, or a header of its own, what it
// lists, then below the scroll the space's own foot between two lines, and the product. The head
// is as tall as the rail's top tile with its margin, so the name lines up with the tile. Folded,
// the panel drops its head and keeps its icons in a column from the top. Unfolding, it is as wide
// as it will be from the first frame and the sidebar uncovers it, so nothing in it wraps or grows
// on the way.
export default function SidebarSpacePanel({
  title,
  subtitle,
  action,
  header,
  foot,
  children,
}: {
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  header?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col md:min-w-[calc(var(--sidebar-width)-var(--sidebar-rail-width)-1px)] md:group-data-[collapsible=icon]:min-w-0">
      {header ?? (
        <SidebarHeader className="h-15 flex-row items-center justify-between gap-2 ps-4 pe-2 group-data-[collapsible=icon]:hidden">
          <div className="grid min-w-0 gap-0.5">
            <h2
              dir="auto"
              className="h-5 truncate text-[15px] leading-5 font-semibold text-foreground"
            >
              {title}
            </h2>
            {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          {action}
        </SidebarHeader>
      )}
      <SidebarContent>{children}</SidebarContent>
      <SidebarFooter>
        {foot && (
          <>
            <SidebarSeparator className={LINE} />
            {foot}
            <SidebarSeparator className={LINE} />
          </>
        )}
        <SidebarFooterAction />
        <SidebarBrandFooter />
      </SidebarFooter>
    </div>
  );
}
