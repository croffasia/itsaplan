import type { ReactNode } from 'react';
import { SidebarFooterAction } from '@/cloud';
import {
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarSeparator,
} from '@/components/ui/sidebar';
import SidebarBrandFooter from '@/components/brand/SidebarBrandFooter';

// The panel beside the rail: the space's name with its action, or a header of its own, what it
// lists, then below the scroll the space's own foot, a line, and the product. The head is as tall
// as the rail's top tile with its margin, so the name lines up with the tile. Folded, the panel
// drops its head and keeps its icons in a column from the top.
export default function SidebarSpacePanel({
  title,
  action,
  header,
  foot,
  children,
}: {
  title?: string;
  action?: ReactNode;
  header?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      {header ?? (
        <SidebarHeader className="h-15 flex-row items-center justify-between gap-2 ps-4 pe-2 group-data-[collapsible=icon]:hidden">
          <h2 className="truncate text-[15px] font-semibold text-foreground">{title}</h2>
          {action}
        </SidebarHeader>
      )}
      <SidebarContent>{children}</SidebarContent>
      <SidebarFooter>
        {foot && (
          <>
            {foot}
            <SidebarSeparator />
          </>
        )}
        <SidebarFooterAction />
        <SidebarBrandFooter />
      </SidebarFooter>
    </div>
  );
}
