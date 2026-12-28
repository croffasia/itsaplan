import type { ReactNode } from 'react';
import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/components/ui/sidebar';
import SidebarFoldingGroup from '@/components/layout/SidebarFoldingGroup';
import { useProjectGroupOpen } from './hooks/useProjectGroupOpen';

// One group of a panel's sections, of a project or of Home: folding under its label when it has
// one. Nothing when none of its entries shows.
export default function SidebarWorkGroup({
  id,
  label,
  items,
}: {
  id: string;
  label?: string;
  items: ReactNode[];
}) {
  const fold = useProjectGroupOpen(id);
  const shown = items.filter(Boolean);
  if (shown.length === 0) return null;
  if (label) {
    return (
      <SidebarFoldingGroup label={label} className="py-0" {...fold}>
        {shown}
      </SidebarFoldingGroup>
    );
  }
  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>{shown}</SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
