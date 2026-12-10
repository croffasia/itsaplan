import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Globe, Users } from 'lucide-react';
import { membersPath, publicSharesPath } from '@/utils/paths';
import { useWorkspaceSlug } from '@/hooks/useWorkspaceSlug';
import { usePermissions } from '@/hooks/usePermissions';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
} from '@/components/ui/sidebar';
import SidebarNavItem from '@/components/layout/SidebarNavItem';

// The Management sidebar group: the project's members and its public links.
export default function SidebarConfigNav({ projectKey }: { projectKey: string | null }) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const ws = useWorkspaceSlug();
  const disabled = !projectKey;
  const { can } = usePermissions();

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{t('management')}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {can('members_manage', 'read') && (
            <SidebarNavItem
              href={projectKey ? membersPath(ws, projectKey) : '#'}
              icon={Users}
              label={t('members')}
              active={pathname.includes('/members')}
              disabled={disabled}
            />
          )}
          <SidebarNavItem
            href={projectKey ? publicSharesPath(ws, projectKey) : '#'}
            icon={Globe}
            label={t('public')}
            active={!!projectKey && pathname === publicSharesPath(ws, projectKey)}
            disabled={disabled}
          />
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
