import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homeMenuParts } from '@/utils/homeSections';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarHomeItem from '@/components/layout/SidebarHomeItem';

// The groups of the menu under Home on one side of the favorites, each with its places.
export default function SidebarHomeGroups({
  place,
}: {
  place: 'beforeFavorites' | 'afterFavorites';
}) {
  const groups = homeMenuParts(useHomeNavSections())[place];
  return groups.map((group) => (
    <SidebarGroup key={group.key}>
      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.sections.map((section) => (
            <SidebarHomeItem key={section.slug} section={section} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ));
}
