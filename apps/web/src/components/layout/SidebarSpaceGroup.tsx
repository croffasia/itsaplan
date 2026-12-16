import type { HomePanelGroup } from '@/utils/homeSections';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarHomeItem from '@/components/layout/SidebarHomeItem';

// A group of places in a space's panel, under its label when it has one.
export default function SidebarSpaceGroup({ group }: { group: HomePanelGroup }) {
  return (
    <SidebarGroup>
      {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
      <SidebarGroupContent>
        <SidebarMenu>
          {group.sections.map((section) => (
            <SidebarHomeItem key={section.slug} section={section} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
