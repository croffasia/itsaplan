import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homeMenuParts } from '@/utils/homeSections';
import SidebarHomeItem from '@/components/layout/SidebarHomeItem';
import SidebarHomeNav from '@/components/layout/SidebarHomeNav';

// The home page's Home with the places of the menu that belong to no group under it.
export default function SidebarHomeSections() {
  const { top } = homeMenuParts(useHomeNavSections());
  return (
    <SidebarHomeNav>
      {top.map((section) => (
        <SidebarHomeItem key={section.slug} section={section} />
      ))}
    </SidebarHomeNav>
  );
}
