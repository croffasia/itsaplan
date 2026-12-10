import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { House } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { homePath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { SidebarGroup, SidebarGroupContent, SidebarMenu } from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The way to the home page, with the items listed right under it. A project's sidebar shows
// only the link, above its own sections.
export default function SidebarHomeNav({ children }: { children?: ReactNode }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const home = homePath(useWorkspaceSlug());

  return (
    <SidebarGroup>
      <SidebarGroupContent>
        <SidebarMenu>
          <SidebarNavItem
            href={home}
            icon={House}
            label={t('home')}
            active={pathname === home}
            disabled={false}
          />
          {children}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
