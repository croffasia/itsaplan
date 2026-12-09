import { usePathname } from 'next/navigation';
import { House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { homePath } from '@/utils/paths';
import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/components/ui/sidebar';
import SidebarHomeSections from '@/components/layout/SidebarHomeSections';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The way to the home page. The home page's sidebar also lists the places under it; a
// project's sidebar shows only the link, above its own sections.
export default function SidebarHomeNav({ sections = false }: { sections?: boolean }) {
  const t = useTranslations('nav');
  const pathname = usePathname();

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarNavItem
            href={homePath}
            icon={House}
            label={t('home')}
            active={pathname === homePath}
            disabled={false}
          />
        </SidebarMenu>
        {sections && <SidebarHomeSections />}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
