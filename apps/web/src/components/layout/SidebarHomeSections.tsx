import { usePathname } from 'next/navigation';
import { useHomeNavSections } from '@/hooks/useHomeNavSections';
import { homePath } from '@/utils/paths';
import { SidebarMenu } from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The places under the home page, listed in its sidebar below Home.
export default function SidebarHomeSections() {
  const pathname = usePathname();
  const { sections } = useHomeNavSections();

  if (!sections.length) return null;
  return (
    <SidebarMenu className="mt-4">
      {sections.map(({ slug, label, icon, badge }) => {
        const href = `${homePath}/${slug}`;
        return (
          <SidebarNavItem
            key={slug}
            href={href}
            icon={icon}
            label={label}
            active={pathname === href}
            disabled={false}
            badge={badge}
          />
        );
      })}
    </SidebarMenu>
  );
}
