import type { HomePanelGroup } from '@/utils/homeSections';
import SidebarHomeItem from '@/components/layout/SidebarHomeItem';
import SidebarWorkGroup from '@/components/layout/SidebarWorkGroup';

// A group of places in a space's panel, folding under its label when it has one.
export default function SidebarSpaceGroup({ group }: { group: HomePanelGroup }) {
  return (
    <SidebarWorkGroup
      id={`${group.space}-${group.key}`}
      label={group.label}
      items={group.sections.map((section) => (
        <SidebarHomeItem key={section.slug} section={section} />
      ))}
    />
  );
}
